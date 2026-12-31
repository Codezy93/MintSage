import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Benchmarking")


@app.cell
def _():
    import statistics
    import sys
    import time
    from pathlib import Path
    from uuid import uuid4

    ROOT = Path(__file__).resolve().parents[1]
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    if str(ROOT / "backend") not in sys.path:
        sys.path.insert(0, str(ROOT / "backend"))

    import altair as alt
    import marimo as mo
    import pandas as pd
    import yaml
    from langgraph.checkpoint.memory import InMemorySaver

    from agent_service.rescue import rescue_graph
    from agent_service.tests.test_rescue import OWNER as RESCUE_OWNER
    from agent_service.tests.test_rescue import Proposer, make_reader
    from agent_service.tests.test_workflow import OWNER, ScriptedModel, reader
    from agent_service.workflow import graph_for
    from forecasting.evaluation import predict, synthetic

    CONFIG = yaml.safe_load((ROOT / "backend" / "forecasting" / "evaluation.yaml").read_text())
    return (
        CONFIG,
        InMemorySaver,
        OWNER,
        Proposer,
        RESCUE_OWNER,
        ScriptedModel,
        alt,
        graph_for,
        make_reader,
        mo,
        pd,
        predict,
        reader,
        rescue_graph,
        statistics,
        synthetic,
        time,
        uuid4,
    )


@app.cell
def _(mo):
    mo.md("""
    # Benchmarking

    Wall-clock timings on this machine for the parts MintSage runs locally:
    forecast model fits, the review graph and the cash-rescue graph. Agent timings
    use the scripted model doubles from the test suite, so they measure graph and
    tool overhead, **not** live model latency. Numbers vary by machine; compare runs
    on the same one.
    """)


@app.cell
def _(mo):
    repeats = mo.ui.slider(start=3, stop=50, value=15, label="Repeats per measurement", show_value=True)
    go = mo.ui.run_button(label="Run benchmarks")
    mo.hstack([repeats, go], justify="start", gap=2)
    return go, repeats


@app.cell
def _(statistics, time):
    def run_sync(coroutine):
        """Runs a coroutine to completion even when the notebook kernel already has an event loop."""
        import asyncio as _asyncio
        from concurrent.futures import ThreadPoolExecutor

        with ThreadPoolExecutor(1) as pool:
            return pool.submit(_asyncio.run, coroutine).result()

    def measure(fn, repeats):
        """Returns per-call milliseconds (median, p95) for `repeats` calls."""
        samples = []
        for _ in range(repeats):
            start = time.perf_counter()
            fn()
            samples.append((time.perf_counter() - start) * 1000)
        samples.sort()
        return statistics.median(samples), samples[max(0, int(len(samples) * 0.95) - 1)], samples

    return measure, run_sync


@app.cell
def _(CONFIG, go, measure, mo, pd, predict, repeats, synthetic):
    mo.stop(not go.value, mo.md("_Press **Run benchmarks**._"))
    _train = synthetic(CONFIG["days"], CONFIG["seed"])[:390]
    _rows = []
    for _name in ["naive", "weekly", "rolling", "arima", "sarima", "lstm"]:
        _n = 3 if _name == "lstm" else repeats.value
        _median, _p95, _ = measure(lambda: predict(_name, _train, CONFIG), _n)
        _rows.append({"model": _name, "median ms": round(_median, 1), "p95 ms": round(_p95, 1), "runs": _n})
    forecast_times = pd.DataFrame(_rows)
    forecast_times
    return (forecast_times,)


@app.cell
def _(
    InMemorySaver,
    OWNER,
    ScriptedModel,
    go,
    graph_for,
    measure,
    mo,
    pd,
    reader,
    repeats,
    run_sync,
    uuid4,
):
    mo.stop(not go.value)

    def _review(topic):
        graph = graph_for(InMemorySaver(), reader, ScriptedModel(), verified_owner=OWNER)
        run_sync(graph.ainvoke({"owner": str(OWNER), "topic": topic, "trigger": "user", "ledger": []}, {"configurable": {"thread_id": str(uuid4())}}))

    _rows = []
    for _topic in ["cash", "recurring", "anomaly", "reconciliation", "scenario", "budget", "weekly"]:
        _median, _p95, _ = measure(lambda: _review(_topic), repeats.value)
        _rows.append({"graph": f"review · {_topic}", "median ms": round(_median, 2), "p95 ms": round(_p95, 2)})
    review_times = pd.DataFrame(_rows)
    return (review_times,)


@app.cell
def _(
    InMemorySaver,
    Proposer,
    RESCUE_OWNER,
    go,
    make_reader,
    measure,
    mo,
    pd,
    repeats,
    rescue_graph,
    run_sync,
    uuid4,
):
    mo.stop(not go.value)

    def _rescue(lowest):
        graph = rescue_graph(InMemorySaver(), make_reader(lowest=lowest), Proposer(), verified_owner=RESCUE_OWNER)
        run_sync(graph.ainvoke({"owner": str(RESCUE_OWNER), "topic": "rescue", "trigger": "user", "ledger": []}, {"configurable": {"thread_id": str(uuid4())}, "recursion_limit": 60}))

    _rows = []
    for _label, _lowest in [("rescue · one round", 410.0), ("rescue · deep gap", 300.0), ("rescue · nothing to do", 650.0)]:
        _median, _p95, _ = measure(lambda: _rescue(_lowest), repeats.value)
        _rows.append({"graph": _label, "median ms": round(_median, 2), "p95 ms": round(_p95, 2)})
    rescue_times = pd.DataFrame(_rows)
    return (rescue_times,)


@app.cell
def _(alt, forecast_times, mo, pd, rescue_times, review_times):
    _graphs = pd.concat([review_times, rescue_times])
    mo.vstack(
        [
            mo.md("## Agent graphs (scripted model, in-memory checkpoints)"),
            alt.Chart(_graphs).mark_bar().encode(x=alt.X("median ms", title="Median ms per run"), y=alt.Y("graph", sort="-x", title=None)).properties(height=320, width="container"),
            mo.ui.table(_graphs, selection=None),
            mo.md("## Forecast model fit and predict (390 days of history, 30-day horizon)"),
            alt.Chart(forecast_times).mark_bar().encode(x=alt.X("median ms", title="Median ms (log)", scale=alt.Scale(type="log")), y=alt.Y("model", sort="-x", title=None)).properties(height=220, width="container"),
        ]
    )


if __name__ == "__main__":
    app.run()
