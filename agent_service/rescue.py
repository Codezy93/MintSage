"""Cash-rescue planner: a plan-act-reflect agent with a human approval gate.

When the projection dips under the cash safety buffer, the planner

1. assesses the gap from the runway view,
2. proposes candidate fixes (deterministic levers plus model suggestions, all bounded),
3. simulates every candidate in parallel with LangGraph ``Send`` (map-reduce),
4. critiques the results and, if nothing fixes the gap, reflects and proposes
   combined plans for another round (at most ``MAX_ROUNDS``),
5. writes verified statements about the best plan, and
6. pauses for the person's approval before anything is applied.

Every candidate passes ``bounded_action`` before simulation and again before it is
applied. The planner never moves money: a transfer is applied as a reminder only.
"""

import math
import operator
from datetime import date, timedelta
from typing import Annotated, Literal, TypedDict
from uuid import UUID

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send, interrupt
from pydantic import BaseModel, Field

from agent_service.planning_tools import PlanningScenario
from agent_service.workflow import money

MAX_ROUNDS = 3
MAX_CANDIDATES = 12
MAX_REDUCTION = 40
MAX_TRANSFER = 5000
EFFORT = {"reduction": 2.0, "pause": 15.0, "transfer_per_50": 1.0}


class Lever(BaseModel):
    """One candidate plan. Any combination of at most three levers."""

    reduction: int = Field(0, ge=0, le=100, description="Spend this percent less on everyday purchases")
    pause: str = Field("", description="Subscription id to pause, from the menu")
    transfer: float = Field(0, ge=0, description="Dollars to move in from savings, by hand")


class Proposals(BaseModel):
    plans: list[Lever] = Field(min_length=1, max_length=6)


class Outcome(TypedDict):
    lever: dict
    lowest: float | None
    crossing: str | None
    allowance: float | None
    ledger_id: str
    sources: list[str]


class RescueState(TypedDict, total=False):
    owner: str
    trigger: str
    topic: str
    scenario: dict
    ledger: list[dict]
    floor: float
    lowest: float | None
    crossing: str | None
    short_today: bool
    subscriptions: list[dict]
    round: int
    candidates: list[dict]
    outcomes: Annotated[list[Outcome], operator.add]
    tried: list[str]
    best: dict
    fixed: bool
    draft: list[dict]
    errors: list[str]
    retries: int
    action: dict
    approved: bool
    autonomy: str
    messages: list[str]
    # Fields of one parallel simulation task sent with Send.
    lever: dict
    as_of: str


def key(lever: dict) -> str:
    return f"{lever.get('reduction', 0)}|{lever.get('pause', '')}|{round(lever.get('transfer', 0), 2)}"


def bounded_action(lever: dict, subscriptions: list[dict], shortfall: float) -> dict | None:
    """Guardrail: clamp or reject anything outside what the planner may suggest."""
    try:
        parsed = Lever.model_validate(lever)
    except ValueError:
        return None
    ids = {s["id"] for s in subscriptions}
    if parsed.pause and parsed.pause not in ids:
        return None
    if parsed.reduction > MAX_REDUCTION:
        return None
    cap = min(MAX_TRANSFER, max(50.0, math.ceil(max(shortfall, 0) * 2 / 50) * 50))
    if parsed.transfer > cap:
        return None
    if not (parsed.reduction or parsed.pause or parsed.transfer):
        return None
    return parsed.model_dump()


def effort(lever: dict) -> float:
    return (
        lever.get("reduction", 0) * EFFORT["reduction"]
        + (EFFORT["pause"] if lever.get("pause") else 0)
        + lever.get("transfer", 0) / 50 * EFFORT["transfer_per_50"]
    )


def describe(lever: dict, subscriptions: list[dict]) -> str:
    monthly = {s["id"]: s["monthly"] for s in subscriptions}
    parts = []
    if lever.get("reduction"):
        parts.append(f"spend {lever['reduction']}% less on everyday purchases")
    if lever.get("pause"):
        amount = monthly.get(lever["pause"])
        parts.append(f"pause the {money(amount)}-a-month subscription" if amount else "pause a subscription")
    if lever.get("transfer"):
        parts.append(f"move {money(lever['transfer'])} from savings yourself")
    return " and ".join(parts) or "no change"


def to_scenario(lever: dict, today: date) -> PlanningScenario:
    return PlanningScenario.model_validate(
        {
            "reduction": lever.get("reduction", 0),
            "bill": lever.get("pause", ""),
            "billChange": -1e6 if lever.get("pause") else 0,
            "transfer": lever.get("transfer", 0),
            "transferDate": today + timedelta(days=1) if lever.get("transfer") else None,
        }
    )


def ahead_cross(data: dict):
    """First future day under the buffer; today's balance can't be changed by any plan."""
    # Older views have no lowestAhead; fall back to the plain measures there.
    return data.get("crossingAhead") if data.get("lowestAhead") is not None else data["crossing"]


def ahead_low(data: dict):
    low = data.get("lowestAhead")
    return low if low is not None else data["lowest"]


def gap(state: "RescueState") -> float:
    """How far the projected low sits under the safety buffer."""
    return state["floor"] - (state.get("lowest") or 0.0)


def statements(state: RescueState) -> list[dict]:
    """The only claims the writer may publish, each bound to simulation evidence."""
    best, subs = state.get("best"), state.get("subscriptions", [])
    if not best:
        return []
    floor = state["floor"]
    claims = [
        {
            "label": "Forecast",
            "evidence": state["ledger"][0]["ledger_id"],
            "text": (
                f"Cash is below the {money(floor)} safety buffer today, and without a change it is projected to fall to {money(state['lowest'])}."
                if state.get("short_today")
                else f"Without a change, cash is projected to fall to {money(state['lowest'])} against a {money(floor)} safety buffer."
            ),
        }
    ]
    lowest = best["lowest"]
    outcome = (
        f"stays at or above the {money(floor)} safety buffer"
        if best["crossing"] is None
        else f"still falls to {money(lowest)}, below the {money(floor)} safety buffer"
    )
    claims.append(
        {
            "label": "Hypothetical",
            "evidence": best["ledger_id"],
            "text": f"If you {describe(best['lever'], subs)}, the lowest projected balance becomes {money(lowest)} and cash {outcome}.",
        }
    )
    return claims


def rescue_graph(saver, reader, model, *, verified_owner: UUID):
    def bound(state) -> UUID:
        owner = UUID(state["owner"])
        if owner != verified_owner:
            raise PermissionError("Tool identity differs from authenticated owner")
        return owner

    async def assess(state: RescueState):
        owner = bound(state)
        runway = reader(owner, "runway", None)
        recurring = reader(owner, "recurring", None)
        data = runway.data.model_dump(mode="json")
        # Only subscriptions scheduled in the plan can be paused in a simulation; ones detected
        # from bank activity aren't bills in the plan yet.
        subs = sorted(
            (
                {"id": c["id"], "monthly": c["monthly"]}
                for c in (r.model_dump(mode="json") for r in recurring.data)
                if not str(c["id"]).startswith("detected:")
            ),
            key=lambda c: -c["monthly"],
        )[:3]
        return {
            "ledger": [runway.model_dump(mode="json")],
            "floor": data["floor"],
            "lowest": ahead_low(data),
            "crossing": ahead_cross(data),
            "short_today": data["opening"] is not None and data["opening"] < data["floor"],
            "subscriptions": subs,
            "round": 0,
            "tried": [],
            "autonomy": "L0",
            "messages": [f"Rescue requested by {state['trigger']}."],
        }

    def needs_rescue(state: RescueState):
        if state.get("lowest") is None or state.get("crossing") is None:
            return "nothing"
        return "propose"

    async def nothing(state: RescueState):
        return {"draft": [], "messages": ["Cash stays above the safety buffer for 60 days, so no rescue is needed."]}

    async def propose(state: RescueState):
        subs, shortfall = state["subscriptions"], gap(state)
        tried = set(state.get("tried", []))
        pool: list[dict] = []
        if state["round"] == 0:
            pool += [{"reduction": r} for r in (10, 20, 30)]
            pool += [{"pause": s["id"]} for s in subs]
            pool.append({"transfer": max(50.0, math.ceil(shortfall / 50) * 50)})
        else:
            # Reflect: combine the strongest partial results from earlier rounds.
            partial = sorted(state.get("outcomes", []), key=lambda o: -(o["lowest"] or -1e12))[:3]
            for a in partial:
                for b in partial:
                    merged = {**a["lever"]}
                    for field, value in b["lever"].items():
                        if value and not merged.get(field):
                            merged[field] = value
                    pool.append(merged)
                pool.append({**a["lever"], "transfer": max(50.0, math.ceil(shortfall / 50) * 50)})
        menu = [{"id": s["id"], "monthly": s["monthly"]} for s in subs]
        results = [
            {"plan": describe(o["lever"], subs), "lowest": o["lowest"], "fixed": o["crossing"] is None}
            for o in state.get("outcomes", [])
        ][-12:]
        try:
            response = await model.with_structured_output(Proposals).ainvoke(
                f"Cash rescue, round {state['round'] + 1}. Cash falls {money(shortfall)} below the {money(state['floor'])} safety buffer. "
                f"Propose up to 6 plans that keep cash above the safety buffer with the least effort. Levers: reduction (0-{MAX_REDUCTION} percent), "
                f"pause (one subscription id from {menu}), transfer (dollars from savings, at most {money(min(MAX_TRANSFER, shortfall * 2))}). "
                f"Results so far: {results}"
            )
            pool += [p.model_dump() for p in response.plans]
        except Exception:
            pass  # deterministic levers still cover the search
        candidates, seen = [], set()
        for lever in pool:
            checked = bounded_action(lever, subs, shortfall)
            if checked and key(checked) not in tried and key(checked) not in seen:
                seen.add(key(checked))
                candidates.append(checked)
        return {"candidates": candidates[:MAX_CANDIDATES], "tried": [*tried, *seen]}

    def fan_out(state: RescueState):
        if not state.get("candidates"):
            return "critique"
        return [
            Send("simulate", {"owner": state["owner"], "lever": lever, "as_of": state["ledger"][0]["as_of"]})
            for lever in state["candidates"]
        ]

    async def simulate(task: RescueState):
        owner = UUID(task["owner"])
        if owner != verified_owner:
            raise PermissionError("Tool identity differs from authenticated owner")
        try:
            evidence = reader(owner, "scenario", to_scenario(task["lever"], date.fromisoformat(task["as_of"])))
        except Exception:
            # One plan the engine can't simulate is dropped; the others still count.
            return {"outcomes": []}
        data = evidence.data.model_dump(mode="json")
        return {
            "outcomes": [
                {
                    "lever": task["lever"],
                    "lowest": ahead_low(data),
                    "crossing": ahead_cross(data),
                    "allowance": data["allowance"],
                    "ledger_id": str(evidence.ledger_id),
                    "sources": evidence.sources,
                }
            ]
        }

    async def critique(state: RescueState):
        outcomes = state.get("outcomes", [])
        fixed = [o for o in outcomes if o["crossing"] is None and o["lowest"] is not None]
        if fixed:
            best = min(fixed, key=lambda o: (effort(o["lever"]), -(o["lowest"] or 0)))
            return {"best": best, "fixed": True}
        partial: dict = dict(max(outcomes, key=lambda o: o["lowest"] or -1e12)) if outcomes else {}
        return {"best": partial, "fixed": False, "round": state["round"] + 1}

    def after_critique(state: RescueState) -> Literal["propose", "writer"]:
        if not state["fixed"] and state["round"] < MAX_ROUNDS and state.get("candidates"):
            return "propose"
        return "writer"

    async def writer(state: RescueState):
        return {"draft": statements(state)}

    async def verifier(state: RescueState):
        allowed = {(c["label"], c["evidence"], c["text"]) for c in statements(state)}
        errors = [c["text"] for c in state.get("draft", []) if (c["label"], c["evidence"], c["text"]) not in allowed]
        best = state.get("best") or {}
        action = {}
        if not errors and state.get("fixed") and best:
            checked = bounded_action(best["lever"], state["subscriptions"], gap(state))
            if checked:
                action = {"rescue": checked, "summary": describe(checked, state["subscriptions"])}
        return {"errors": errors, "action": action, "autonomy": "L2" if action else "L0"}

    def approval(state: RescueState):
        answer = interrupt({"rescue": state["action"]})
        return {"approved": answer is True}

    g = StateGraph(RescueState)
    g.add_node("assess", assess, timeout=30)
    g.add_node("nothing", nothing, timeout=5)
    g.add_node("propose", propose, timeout=190)
    g.add_node("simulate", simulate, timeout=30)  # type: ignore[arg-type]  # Send passes a task-shaped state
    g.add_node("critique", critique, timeout=5)
    g.add_node("writer", writer, timeout=5)
    g.add_node("verifier", verifier, timeout=5)
    g.add_node("approval", approval)
    g.add_edge(START, "assess")
    g.add_conditional_edges("assess", needs_rescue, {"nothing": "nothing", "propose": "propose"})
    g.add_edge("nothing", END)
    g.add_conditional_edges("propose", fan_out, ["simulate", "critique"])
    g.add_edge("simulate", "critique")
    g.add_conditional_edges("critique", after_critique, {"propose": "propose", "writer": "writer"})
    g.add_edge("writer", "verifier")
    g.add_conditional_edges("verifier", lambda s: "approval" if s["action"] else END, {"approval": "approval", END: END})
    g.add_edge("approval", END)
    return g.compile(checkpointer=saver)
