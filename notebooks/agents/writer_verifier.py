import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Writer and verifier")


@app.cell
def _():
    import sys
    from pathlib import Path

    ROOT = Path(__file__).resolve().parents[2]
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    if str(ROOT / "backend") not in sys.path:
        sys.path.insert(0, str(ROOT / "backend"))

    import marimo as mo
    import pandas as pd

    from agent_service.tests.test_workflow import OWNER, reader
    from agent_service.workflow import catalog, verify

    VIEWS = ["runway", "recurring", "flags", "history", "spending", "budgets", "weekly"]
    return OWNER, VIEWS, catalog, mo, pd, reader, verify


@app.cell
def _(mo):
    mo.md("""
    # Writer and verifier

    The writer may only **select** statements that MintSage templated from tool
    evidence; it never writes numbers itself. The verifier accepts a claim only when
    its label, evidence ID and full text match a template exactly. Edit a claim below
    (change a figure, a date or the label) and see the verifier's decision live.
    """)


@app.cell
def _(VIEWS, mo):
    view = mo.ui.dropdown(options=VIEWS, value="runway", label="Evidence view")
    view
    return (view,)


@app.cell
def _(OWNER, catalog, mo, pd, reader, view):
    entry = reader(OWNER, view.value, None).model_dump(mode="json")
    options = catalog([entry])
    mo.vstack(
        [
            mo.md(f"Evidence `{entry['ledger_id'][:8]}…`, view **{view.value}**, sources {entry['sources']}"),
            mo.ui.table(pd.DataFrame([{k: o[k] for k in ("label", "text")} for o in options]), selection=None) if options else mo.md("_This view produced no statements for the fixture._"),
        ]
    )
    return (options,)


@app.cell
def _(mo, options):
    mo.stop(not options)
    pick = mo.ui.dropdown(options={o["text"]: i for i, o in enumerate(options)}, value=options[0]["text"], label="Start from statement")
    pick
    return (pick,)


@app.cell
def _(mo, options, pick):
    _base = options[pick.value]
    text = mo.ui.text_area(value=_base["text"], label="Claim text (try changing a number)", full_width=True)
    label = mo.ui.dropdown(options=["Observed", "Forecast", "Hypothetical"], value=_base["label"], label="Label")
    mo.vstack([text, label])
    return label, text


@app.cell
def _(label, mo, options, pick, text, verify):
    _claim = {"label": label.value, "evidence": options[pick.value]["evidence"], "text": text.value}
    _errors = verify([_claim], options)
    mo.callout(
        mo.md("**Accepted.** The claim matches a template exactly." if not _errors else "**Rejected.** The writer would get this back with the rejected text and try again (three tries, then the run refuses)."),
        kind="success" if not _errors else "danger",
    )


if __name__ == "__main__":
    app.run()
