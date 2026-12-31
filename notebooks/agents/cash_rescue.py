import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Cash-rescue planner")


@app.cell
def _():
    import sys
    from concurrent.futures import ThreadPoolExecutor
    from pathlib import Path
    from uuid import uuid4

    ROOT = Path(__file__).resolve().parents[2]
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    if str(ROOT / "backend") not in sys.path:
        sys.path.insert(0, str(ROOT / "backend"))

    import asyncio

    import altair as alt
    import marimo as mo
    import pandas as pd
    from langgraph.checkpoint.memory import InMemorySaver
    from langgraph.types import Command

    from agent_service.rescue import (
        MAX_REDUCTION,
        MAX_ROUNDS,
        bounded_action,
        describe,
        effort,
        rescue_graph,
    )
    from agent_service.tests.test_rescue import (
        FLOOR,
        OWNER,
        SUBS,
        Proposer,
        make_reader,
    )

    def run_sync(coroutine):
        """Runs a coroutine to completion even inside the notebook kernel's event loop."""
        with ThreadPoolExecutor(1) as pool:
            return pool.submit(asyncio.run, coroutine).result()

    return (
        Command,
        FLOOR,
        InMemorySaver,
        MAX_REDUCTION,
        MAX_ROUNDS,
        OWNER,
        Proposer,
        SUBS,
        alt,
        bounded_action,
        describe,
        effort,
        make_reader,
        mo,
        pd,
        rescue_graph,
        run_sync,
        uuid4,
    )


@app.cell
def _(FLOOR, MAX_REDUCTION, MAX_ROUNDS, mo):
    mo.md(
        f"""
        # Cash-rescue planner

        A plan-act-reflect agent: **assess → propose → simulate every plan in parallel
        (LangGraph `Send`) → critique → reflect (up to {MAX_ROUNDS} rounds) → verify →
        wait for approval**. Levers are bounded: at most {MAX_REDUCTION}% less everyday
        spending, pausing one listed subscription, or moving up to twice the gap from
        savings yourself. The simulator below is the test fixture: each lever lifts the
        lowest balance by a fixed amount. The cushion is ${FLOOR:,.0f}.
        """
    )


@app.cell
def _(mo):
    lowest = mo.ui.slider(start=0, stop=700, step=10, value=410, label="Projected lowest balance ($)", show_value=True)
    per_percent = mo.ui.slider(start=0.5, stop=8, step=0.5, value=4, label="$ gained per 1% less spending", show_value=True)
    transfer_rate = mo.ui.slider(start=0.1, stop=1, step=0.1, value=1, label="Share of a transfer that counts", show_value=True)
    mo.vstack([lowest, per_percent, transfer_rate])
    return lowest, per_percent, transfer_rate


@app.cell
def _(
    InMemorySaver,
    OWNER,
    Proposer,
    lowest,
    make_reader,
    per_percent,
    rescue_graph,
    run_sync,
    transfer_rate,
    uuid4,
):
    effect = {"reduction": per_percent.value, "pause": {"gym": 40.0, "stream": 15.0}, "transfer": transfer_rate.value}
    graph = rescue_graph(InMemorySaver(), make_reader(lowest=float(lowest.value), effect=effect), Proposer(), verified_owner=OWNER)
    thread = {"configurable": {"thread_id": str(uuid4())}, "recursion_limit": 60}
    state = run_sync(graph.ainvoke({"owner": str(OWNER), "topic": "rescue", "trigger": "user", "ledger": []}, thread))
    return graph, state, thread


@app.cell
def _(FLOOR, SUBS, alt, describe, effort, mo, pd, state):
    _outcomes = state.get("outcomes", [])
    mo.stop(not _outcomes, mo.callout(mo.md(state.get("messages", ["No plan."])[-1]), kind="success"))
    _best = state.get("best", {})
    _frame = pd.DataFrame(
        [
            {
                "plan": describe(o["lever"], SUBS),
                "lowest": o["lowest"],
                "fixes it": o["crossing"] is None,
                "effort": round(effort(o["lever"]), 1),
                "chosen": o["ledger_id"] == _best.get("ledger_id"),
            }
            for o in _outcomes
        ]
    )
    _bars = alt.Chart(_frame).mark_bar().encode(
        x=alt.X("lowest", title="Lowest projected balance ($)"),
        y=alt.Y("plan", sort="-x", title=None),
        color=alt.condition("datum.chosen", alt.value("#007F5F"), alt.value("#C9CDC6")),
        tooltip=["plan", "lowest", "effort", "fixes it"],
    )
    _rule = alt.Chart(pd.DataFrame({"x": [FLOOR]})).mark_rule(color="#941B0C", strokeDash=[6, 4]).encode(x="x")
    mo.vstack(
        [
            mo.hstack(
                [
                    mo.stat(value=str(len(_outcomes)), label="Plans simulated"),
                    mo.stat(value=str(state.get("round", 0) + (1 if state.get("fixed") else 0)), label="Rounds"),
                    mo.stat(value="yes" if state.get("fixed") else "closest only", label="Gap closed"),
                ],
                justify="start",
            ),
            (_bars + _rule).properties(height=max(200, 26 * len(_frame)), width="container", title="Every simulated plan (green = chosen, red line = cushion)"),
            mo.ui.table(_frame.sort_values(["fixes it", "effort"], ascending=[False, True]), selection=None),
            mo.md("**Verified statements**\n\n" + "\n".join(f"- *{c['label']}*: {c['text']}" for c in state.get("draft", []))),
        ]
    )


@app.cell
def _(mo):
    probe_reduction = mo.ui.slider(start=0, stop=100, value=60, label="Try a reduction %", show_value=True)
    probe_transfer = mo.ui.number(start=0, stop=10000, value=1000, label="Try a transfer $")
    mo.vstack([mo.md("**Guardrail probe**: would the planner allow this lever for a $90 gap?"), mo.hstack([probe_reduction, probe_transfer], justify="start")])
    return probe_reduction, probe_transfer


@app.cell
def _(SUBS, bounded_action, mo, probe_reduction, probe_transfer):
    _checked = bounded_action({"reduction": probe_reduction.value, "transfer": probe_transfer.value}, SUBS, 90)
    mo.callout(mo.md(f"Allowed: `{_checked}`" if _checked else "Rejected: outside the planner's bounds, so it is never simulated or applied."), kind="success" if _checked else "warn")


@app.cell
def _(mo, state):
    _paused = "__interrupt__" in state
    approve = mo.ui.run_button(label="Approve the plan", disabled=not _paused)
    decline = mo.ui.run_button(label="Decline", disabled=not _paused)
    mo.hstack([approve, decline], justify="start")
    return approve, decline


@app.cell
def _(Command, approve, decline, graph, mo, run_sync, thread):
    mo.stop(not (approve.value or decline.value))
    _resumed = run_sync(graph.ainvoke(Command(resume=bool(approve.value)), thread))
    mo.callout(mo.md(f"`approved = {_resumed.get('approved')}`. In the app the worker now pauses the subscription or lowers budgets; a transfer stays a reminder."), kind="success" if approve.value else "neutral")


if __name__ == "__main__":
    app.run()
