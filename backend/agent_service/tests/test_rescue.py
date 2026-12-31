import asyncio
from datetime import date
from uuid import uuid4

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from agent_service.planning_tools import PlanningEvidence
from agent_service.rescue import (
    MAX_REDUCTION,
    Lever,
    Proposals,
    bounded_action,
    rescue_graph,
)

OWNER = uuid4()
FLOOR, LOWEST = 500.0, 410.0
SUBS = [{"id": "gym", "monthly": 39.99, "last": 39.99, "change": 0}, {"id": "stream", "monthly": 15.49, "last": 15.49, "change": 0}]


def evidence(view, data):
    return PlanningEvidence.model_validate(
        {"ledger_id": uuid4(), "currency": "USD", "as_of": date(2026, 12, 3), "assumptions": ["fixture"], "view": view, "sources": ["r1"], "data": data}
    )


def runway(lowest, crossing):
    return {"opening": 1840, "lowest": lowest, "crossing": crossing, "noIncomeCrossing": None, "floor": FLOOR,
            "allowance": None, "payday": "2026-12-15", "beforePayday": None}


def make_reader(lowest=LOWEST, effect=None, log=None):
    """Each lever lifts the lowest balance by a fixed amount, so the outcome is predictable."""
    effect = effect or {"reduction": 4.0, "pause": {"gym": 40.0, "stream": 15.0}, "transfer": 1.0}

    def read(owner, view, scenario):
        assert owner == OWNER
        if log is not None:
            log.append(view)
        if view == "runway":
            return evidence(view, runway(lowest, None if lowest >= FLOOR else "2026-12-13"))
        if view == "recurring":
            return evidence(view, SUBS)
        lifted = lowest + scenario.reduction * effect["reduction"] + scenario.transfer * effect["transfer"]
        if scenario.bill:
            lifted += effect["pause"][scenario.bill]
        return evidence("scenario", {**runway(lifted, None if lifted >= FLOOR else "2026-12-13"), "budgets": []})

    return read


class Proposer:
    """Model double: proposes one valid plan and one that breaks the limits."""

    def __init__(self):
        self.prompts = []

    def with_structured_output(self, schema):
        assert schema is Proposals
        outer = self

        class Bound:
            async def ainvoke(self, prompt):
                outer.prompts.append(prompt)
                return Proposals(plans=[Lever.model_validate({"reduction": 15, "pause": "stream"}), Lever.model_validate({"reduction": 90})])

        return Bound()


def run(graph, arg, thread):
    return asyncio.run(graph.ainvoke(arg, {"configurable": {"thread_id": thread}, "recursion_limit": 60}))


def start():
    return {"owner": str(OWNER), "topic": "rescue", "trigger": "user", "ledger": []}


def test_guardrail_bounds_every_lever():
    assert bounded_action({"reduction": MAX_REDUCTION + 1}, SUBS, 90) is None
    assert bounded_action({"pause": "unknown"}, SUBS, 90) is None
    assert bounded_action({"transfer": 1000}, SUBS, 90) is None  # more than twice the gap
    assert bounded_action({}, SUBS, 90) is None
    assert bounded_action({"pause": "gym", "transfer": 100}, SUBS, 90) == {"reduction": 0, "pause": "gym", "transfer": 100.0}


def test_finds_least_effort_fix_in_parallel_and_waits_for_approval():
    log: list[str] = []
    model = Proposer()
    graph = rescue_graph(InMemorySaver(), make_reader(log=log), model, verified_owner=OWNER)
    thread = str(uuid4())
    state = run(graph, start(), thread)
    # Round one simulated every bounded candidate; the out-of-bounds model plan was dropped.
    assert log[:2] == ["runway", "recurring"] and log.count("scenario") == len(state["outcomes"]) >= 6
    assert all(o["lever"]["reduction"] <= MAX_REDUCTION for o in state["outcomes"])
    assert state["fixed"] and state["best"]["crossing"] is None
    # Cheapest fix by effort: a $100 transfer (effort 2) beats 30% (60) and the pause+15% plan (45).
    assert state["best"]["lever"] == {"reduction": 0, "pause": "", "transfer": 100.0}
    assert state["action"]["rescue"] == state["best"]["lever"] and state["autonomy"] == "L2"
    assert "If you move $100.00 from savings yourself" in state["draft"][1]["text"]
    assert "__interrupt__" in state  # paused for the person
    resumed = run(graph, Command(resume=True), thread)
    assert resumed["approved"] is True


def test_reflects_and_combines_when_no_single_lever_fixes_it():
    # A deep gap: no single lever is enough, so the planner must combine them.
    weak = {"reduction": 1.0, "pause": {"gym": 40.0, "stream": 15.0}, "transfer": 0.2}
    graph = rescue_graph(InMemorySaver(), make_reader(lowest=300, effect=weak), Proposer(), verified_owner=OWNER)
    state = run(graph, start(), str(uuid4()))
    assert state["round"] >= 1
    combined = [o for o in state["outcomes"] if sum(bool(v) for v in o["lever"].values()) >= 2]
    assert combined, "reflection should try combined plans"


def test_no_rescue_when_cash_stays_above_the_cushion():
    graph = rescue_graph(InMemorySaver(), make_reader(lowest=650), Proposer(), verified_owner=OWNER)
    state = run(graph, start(), str(uuid4()))
    assert state["draft"] == [] and "no rescue is needed" in state["messages"][-1]


def test_rejects_a_different_owner():
    graph = rescue_graph(InMemorySaver(), make_reader(), Proposer(), verified_owner=uuid4())
    with pytest.raises(PermissionError):
        run(graph, start(), str(uuid4()))


def test_a_plan_the_engine_rejects_is_dropped_not_fatal():
    base = make_reader()

    def flaky(owner, view, scenario):
        if view == "scenario" and scenario.bill:
            raise RuntimeError("engine rejected the bill")
        return base(owner, view, scenario)

    graph = rescue_graph(InMemorySaver(), flaky, Proposer(), verified_owner=OWNER)
    state = run(graph, start(), str(uuid4()))
    assert state["fixed"] and all(not o["lever"]["pause"] for o in state["outcomes"])
