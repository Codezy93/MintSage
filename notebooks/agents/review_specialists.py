import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Review specialists")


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

    import marimo as mo
    import pandas as pd
    from langgraph.checkpoint.memory import InMemorySaver
    from langgraph.types import Command

    from agent_service.tests.test_workflow import OWNER, ScriptedModel, reader
    from agent_service.workflow import ROLES, catalog, graph_for

    def run_sync(coroutine):
        """Runs a coroutine to completion even inside the notebook kernel's event loop."""
        with ThreadPoolExecutor(1) as pool:
            return pool.submit(asyncio.run, coroutine).result()

    return (
        Command,
        InMemorySaver,
        OWNER,
        ROLES,
        ScriptedModel,
        catalog,
        graph_for,
        mo,
        pd,
        reader,
        run_sync,
        uuid4,
    )


@app.cell
def _(mo):
    mo.md("""
    # Review specialists

    One LangGraph pipeline serves seven review topics: **supervisor → specialist
    (reason ⇄ observe) → writer → verifier → approval or refuse**. Each topic's
    specialist may call only its own read tools. Pick a topic and run it against
    fixture finance data with the scripted test model. Raise *seeded bad drafts* to
    make the writer invent a figure and watch the verifier reject it.
    """)


@app.cell
def _(ROLES, mo):
    topic = mo.ui.dropdown(options=list(ROLES), value="cash", label="Topic")
    corrupt = mo.ui.slider(start=0, stop=3, value=1, label="Seeded bad drafts", show_value=True)
    mo.hstack([topic, corrupt], justify="start", gap=2)
    return corrupt, topic


@app.cell
def _(ROLES, mo, pd, topic):
    mo.vstack(
        [
            mo.md(f"**Reads allowed for `{topic.value}`:** {', '.join(ROLES[topic.value])}"),
            mo.ui.table(pd.DataFrame([{"topic": t, "reads": ", ".join(v)} for t, v in ROLES.items()]), selection=None, label="All specialists"),
        ]
    )


@app.cell
def _(
    InMemorySaver,
    OWNER,
    ScriptedModel,
    corrupt,
    graph_for,
    reader,
    run_sync,
    topic,
    uuid4,
):
    reads = []

    def traced(owner, view, scenario):
        reads.append(view)
        return reader(owner, view, scenario)

    model = ScriptedModel(corrupt.value)
    saver = InMemorySaver()
    graph = graph_for(saver, traced, model, verified_owner=OWNER)
    thread = {"configurable": {"thread_id": str(uuid4())}}
    state = run_sync(graph.ainvoke({"owner": str(OWNER), "topic": topic.value, "trigger": "user", "ledger": []}, thread))
    return graph, model, reads, state, thread


@app.cell
def _(catalog, mo, model, pd, reads, state):
    _options = catalog(state.get("ledger", []))
    _paused = "__interrupt__" in state
    mo.vstack(
        [
            mo.hstack(
                [
                    mo.stat(value=" → ".join(reads) or "none", label="Tool reads"),
                    mo.stat(value=str(state.get("retries", 0)), label="Rejected drafts"),
                    mo.stat(value=state.get("autonomy", "L0"), label="Autonomy"),
                    mo.stat(value="paused for approval" if _paused else ("refused" if state.get("messages", [""])[-1].startswith("The evidence") else "finished"), label="Outcome"),
                ],
                justify="start",
            ),
            mo.md("**Statements the writer may choose from** (templated from tool evidence)"),
            mo.ui.table(pd.DataFrame([{k: o[k] for k in ("label", "text")} for o in _options]), selection=None) if _options else mo.md("_No evidence._"),
            mo.md("**Final verified draft**"),
            mo.ui.table(pd.DataFrame(state.get("draft", [])), selection=None) if state.get("draft") else mo.md("_Empty._"),
            mo.accordion({f"Model prompts ({len(model.calls)})": mo.md("\n\n---\n\n".join(f"```\n{p[:1500]}\n```" for p in model.calls))}),
        ]
    )


@app.cell
def _(mo, state):
    approve = mo.ui.run_button(label="Approve the budget", disabled="__interrupt__" not in state)
    decline = mo.ui.run_button(label="Decline", disabled="__interrupt__" not in state)
    mo.vstack([mo.md("**Approval** (only the budget topic pauses here)"), mo.hstack([approve, decline], justify="start")])
    return approve, decline


@app.cell
def _(Command, approve, decline, graph, mo, run_sync, thread):
    mo.stop(not (approve.value or decline.value))
    _resumed = run_sync(graph.ainvoke(Command(resume=bool(approve.value)), thread))
    mo.callout(mo.md(f"Resumed with **{'approve' if approve.value else 'decline'}** → `approved = {_resumed.get('approved')}`. In the app, the worker would now apply or discard the budget."), kind="success" if approve.value else "neutral")


if __name__ == "__main__":
    app.run()
