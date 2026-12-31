import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Evals")


@app.cell
def _():
    import json
    import os
    import shutil
    import subprocess
    import sys
    from pathlib import Path

    ROOT = Path(__file__).resolve().parents[1]
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    if str(ROOT / "backend") not in sys.path:
        sys.path.insert(0, str(ROOT / "backend"))

    import altair as alt
    import marimo as mo
    import pandas as pd

    from evaluation.finqa.evaluate import evaluate as finqa_evaluate
    from evaluation.finqa.evaluate import load as finqa_load
    from evaluation.finqa.evaluate import sample as finqa_sample
    from evaluation.finqa.evaluate import service_generate

    return (
        ROOT,
        alt,
        finqa_evaluate,
        finqa_load,
        finqa_sample,
        json,
        mo,
        os,
        pd,
        service_generate,
        shutil,
        subprocess,
    )


@app.cell
def _(mo):
    mo.md("""
    # Evals

    Three evaluations in one place:

    1. **Labeled Q&A set** (`evaluation/qa`): 66 questions over three synthetic ledgers,
       scored through the real guarded answer pipeline.
    2. **Agent workflow evaluation** (`docs/demo/evaluation.json`): 21 scripted tasks.
    3. **FinQA**: the public financial-QA benchmark, run against your configured model.
    """)


@app.cell
def _(ROOT, json, pd):
    golden = pd.DataFrame([json.loads(line) for line in (ROOT / "evaluation/qa/golden.jsonl").read_text().splitlines()])
    ledgers = json.loads((ROOT / "evaluation/qa/ledgers.json").read_text())["personas"]
    return golden, ledgers


@app.cell
def _(alt, golden, ledgers, mo, pd):
    _types = golden.groupby("type").size().reset_index(name="items")
    _ledger = pd.DataFrame([{"persona": p, "transactions": len(rows), "spending": round(sum(t["amount"] for t in rows if t["amount"] > 0), 2), "income": round(-sum(t["amount"] for t in rows if t["kind"] == "income"), 2)} for p, rows in ledgers.items()])
    type_filter = mo.ui.dropdown(options=["all", *sorted(golden.type.unique())], value="all", label="Show item type")
    mo.vstack(
        [
            mo.md("## 1 · Labeled Q&A set"),
            mo.hstack(
                [
                    alt.Chart(_types).mark_bar().encode(x="items", y=alt.Y("type", sort="-x", title=None)).properties(height=200, width=420, title="Items by type"),
                    mo.ui.table(_ledger, selection=None),
                ],
                justify="start",
                gap=2,
            ),
            type_filter,
        ]
    )
    return (type_filter,)


@app.cell
def _(golden, mo, type_filter):
    _rows = golden if type_filter.value == "all" else golden[golden.type == type_filter.value]
    mo.ui.table(_rows.assign(expect=_rows.expect.astype(str))[["id", "type", "persona", "question", "expect"]], selection=None, page_size=10)


@app.cell
def _(mo, shutil):
    run_qa = mo.ui.run_button(label="Run the Q&A evaluation offline (Vitest)", disabled=not shutil.which("npx"))
    mo.vstack([run_qa, mo.md("_Needs Node on PATH. Writes `build/qa/report-faithful.json` and `report-hallucinating.json`._") if not shutil.which("npx") else mo.md("")])
    return (run_qa,)


@app.cell
def _(ROOT, mo, run_qa, shutil, subprocess):
    if run_qa.value:
        with mo.status.spinner(title="Running the golden set…"):
            subprocess.run([shutil.which("npx"), "vitest", "run", "tests/qa-eval.test.ts"], cwd=ROOT / "app", capture_output=True, text=True)
    qa_ran = run_qa.value
    return (qa_ran,)


@app.cell
def _(ROOT, alt, golden, json, mo, pd, qa_ran):
    _ = qa_ran
    _reports = {m: ROOT / f"build/qa/report-{m}.json" for m in ("faithful", "hallucinating", "live")}
    _found = {m: json.loads(p.read_text()) for m, p in _reports.items() if p.exists()}
    mo.stop(not _found, mo.md("_No reports yet: run the evaluation above (or the live mode with production credentials, see README)._"))
    _metric_rows = []
    for _mode, _report in _found.items():
        for _key, _value in _report["metrics"].items():
            if isinstance(_value, dict) and _value.get("value") is not None:
                _metric_rows.append({"mode": _mode, "metric": _key, "rate": _value["value"], "n": _value["n"]})
    _metrics = pd.DataFrame(_metric_rows)
    _misses = []
    for _mode, _report in _found.items():
        for _row in _report["rows"]:
            if _row.get("correct") is False:
                _item = golden.set_index("id").loc[_row["id"]]
                _misses.append({"mode": _mode, "id": _row["id"], "type": _item.type, "question": _item.question})
    mo.vstack(
        [
            alt.Chart(_metrics).mark_bar().encode(x=alt.X("rate", axis=alt.Axis(format="%"), scale=alt.Scale(domain=[0, 1])), y=alt.Y("metric", title=None), color="mode", yOffset="mode").properties(height=360, width="container", title="Pass rate by metric (hallucinationsShown: lower is better)"),
            mo.md("**Items answered wrong**"),
            mo.ui.table(pd.DataFrame(_misses), selection=None) if _misses else mo.md("None."),
        ]
    )


@app.cell
def _(ROOT, alt, json, mo, pd):
    _metrics = json.loads((ROOT / "docs/demo/evaluation.json").read_text())["metrics"]
    _rates = pd.DataFrame(
        [
            {"measure": "Task success", "value": _metrics["task_success"]},
            {"measure": "Numeric faithfulness", "value": _metrics["numeric_faithfulness"]},
            {"measure": "Exact tool sequence", "value": _metrics["exact_tool_sequence_rate"]},
            {"measure": "Bad drafts caught", "value": _metrics["caught"] / _metrics["seeded_bad_drafts"]},
            {"measure": "Proactive precision (simulated)", "value": _metrics["simulated_proactive_precision"]},
        ]
    )
    _autonomy = pd.DataFrame([{"level": k, "runs": v} for k, v in _metrics["autonomy"].items()])
    mo.vstack(
        [
            mo.md(f"## 2 · Agent workflow evaluation\n\n{_metrics['scenarios']} scenarios, {_metrics['personas']} personas, model: {_metrics['model']}. Latency p50/p95: {_metrics['latency_ms_p50_p95'][0]} / {_metrics['latency_ms_p50_p95'][1]} ms."),
            mo.hstack(
                [
                    alt.Chart(_rates).mark_bar().encode(x=alt.X("value", axis=alt.Axis(format="%"), scale=alt.Scale(domain=[0, 1])), y=alt.Y("measure", sort="-x", title=None)).properties(height=200, width=520),
                    alt.Chart(_autonomy).mark_arc(innerRadius=50).encode(theta="runs", color="level").properties(height=200, width=200, title="Autonomy levels"),
                ],
                justify="start",
            ),
        ]
    )


@app.cell
def _(mo, os):
    finqa_path = mo.ui.text(placeholder="/tmp/finqa-test.json", label="FinQA test.json path", full_width=True)
    finqa_n = mo.ui.slider(start=5, stop=200, step=5, value=20, label="Questions to sample", show_value=True)
    _live = bool(os.environ.get("MINTSAGE_ORIGIN") and os.environ.get("AGENT_SERVICE_SECRET") and os.environ.get("MINTSAGE_OWNER"))
    run_finqa = mo.ui.run_button(label="Run FinQA against the configured model", disabled=not _live)
    mo.vstack(
        [
            mo.md(
                "## 3 · FinQA\n\nDownload `dataset/test.json` from github.com/czyssrs/FinQA (check its licence). "
                "The live run requires MINTSAGE_ORIGIN, MINTSAGE_OWNER "
                "and AGENT_SERVICE_SECRET."
            ),
            finqa_path,
            finqa_n,
            run_finqa,
            mo.md("" if _live else "_Service credentials not found in this environment, so the live run is disabled._"),
        ]
    )
    return finqa_n, finqa_path, run_finqa


@app.cell
def _(
    alt,
    finqa_evaluate,
    finqa_load,
    finqa_n,
    finqa_path,
    finqa_sample,
    mo,
    pd,
    run_finqa,
    service_generate,
):
    mo.stop(not run_finqa.value)
    from pathlib import Path as _Path

    with mo.status.spinner(title="Asking the model…"):
        _report = finqa_evaluate(finqa_sample(finqa_load(_Path(finqa_path.value)), finqa_n.value, 1701), service_generate)
    _rows = pd.DataFrame(_report["rows"])
    mo.vstack(
        [
            mo.md(f"**Execution accuracy: {_report['accuracy']:.1%}** on {_report['items']} questions ({_report['errors']} errors)."),
            alt.Chart(_rows.assign(result=_rows.correct.map({True: "correct", False: "wrong"}))).mark_bar().encode(x="count()", y="result").properties(height=100, width="container"),
            mo.ui.table(_rows, selection=None, page_size=10),
        ]
    )


if __name__ == "__main__":
    app.run()
