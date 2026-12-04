import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Testing")


@app.cell
def _():
    import json
    import os
    import shutil
    import subprocess
    import sys
    import tempfile
    import xml.etree.ElementTree as ET
    from pathlib import Path

    import altair as alt
    import marimo as mo
    import pandas as pd

    ROOT = Path(__file__).resolve().parents[1]
    PYTHON = sys.executable
    return (
        ET,
        PYTHON,
        ROOT,
        alt,
        json,
        mo,
        os,
        pd,
        shutil,
        subprocess,
        tempfile,
    )


@app.cell
def _(mo):
    mo.md("""
    # Testing

    Runs the same checks as CI from inside the notebook and shows each result as a
    table: Python tests (pytest), web tests (Vitest), and the linters and type
    checkers. Database integration tests run only when `AGENT_TEST_POSTGRES` points
    at a disposable PostgreSQL cluster; otherwise they show as skipped.
    """)


@app.cell
def _(mo, os):
    suites = mo.ui.multiselect(
        options=["Python tests", "Web tests", "Lint and types"],
        value=["Python tests", "Web tests"],
        label="Suites",
    )
    run = mo.ui.run_button(label="Run selected suites")
    postgres = "set" if os.environ.get("AGENT_TEST_POSTGRES") else "not set (database tests will skip)"
    mo.vstack([mo.hstack([suites, run], justify="start", gap=2), mo.md(f"`AGENT_TEST_POSTGRES`: {postgres}")])
    return run, suites


@app.cell
def _(ET, PYTHON, ROOT, subprocess, tempfile):
    def run_pytest():
        """Runs pytest with a JUnit report and returns one row per test."""
        with tempfile.TemporaryDirectory() as tmp:
            report = f"{tmp}/junit.xml"
            proc = subprocess.run(
                [PYTHON, "-m", "pytest", "-q", "-p", "no:warnings", f"--junitxml={report}",
                 "forecasting/tests", "agent_service/tests", "evaluation/tests"],
                cwd=ROOT, capture_output=True, text=True,
            )
            rows = []
            for case in ET.parse(report).getroot().iter("testcase"):
                status = "passed"
                for child in case:
                    if child.tag in ("failure", "error"):
                        status = "failed"
                    elif child.tag == "skipped":
                        status = "skipped"
                rows.append({"suite": "python", "file": case.get("classname", "").rsplit(".", 1)[-1], "test": case.get("name"), "status": status, "seconds": float(case.get("time", 0))})
        return rows, proc.stdout[-2000:] + proc.stderr[-2000:]

    return (run_pytest,)


@app.cell
def _(ROOT, json, shutil, subprocess, tempfile):
    def run_vitest():
        """Runs Vitest with a JSON report. Needs Node and `npm ci --prefix app`."""
        npx = shutil.which("npx")
        if not npx:
            return [], "npx not found on PATH: install Node 26 or load nvm before starting marimo."
        with tempfile.TemporaryDirectory() as tmp:
            report = f"{tmp}/vitest.json"
            proc = subprocess.run([npx, "vitest", "run", "--reporter=json", f"--outputFile={report}"], cwd=ROOT / "app", capture_output=True, text=True)
            try:
                data = json.loads(open(report).read())
            except FileNotFoundError:
                return [], proc.stdout[-2000:] + proc.stderr[-2000:]
        rows = [
            {"suite": "web", "file": result["name"].rsplit("/", 1)[-1], "test": test["title"], "status": test["status"].replace("pending", "skipped"), "seconds": (test.get("duration") or 0) / 1000}
            for result in data["testResults"]
            for test in result["assertionResults"]
        ]
        return rows, ""

    return (run_vitest,)


@app.cell
def _(PYTHON, ROOT, shutil, subprocess):
    def run_static():
        checks = [
            ("ruff", [PYTHON, "-m", "ruff", "check", "forecasting", "agent_service", "deploy", "evaluation"], ROOT),
            ("mypy", [PYTHON, "-m", "mypy", "forecasting", "agent_service", "deploy", "evaluation"], ROOT),
        ]
        if shutil.which("npx"):
            checks += [("eslint", ["npx", "eslint", "src", "tests"], ROOT / "app"), ("tsc", ["npx", "tsc", "--noEmit", "-p", "."], ROOT / "app")]
        rows = []
        for name, command, cwd in checks:
            proc = subprocess.run(command, cwd=cwd, capture_output=True, text=True)
            rows.append({"check": name, "status": "passed" if proc.returncode == 0 else "failed", "output": (proc.stdout + proc.stderr).strip()[-400:]})
        return rows

    return (run_static,)


@app.cell
def _(mo, run, run_pytest, run_static, run_vitest, suites):
    mo.stop(not run.value, mo.md("_Choose suites and press **Run selected suites**._"))
    results, logs, static = [], [], []
    with mo.status.spinner(title="Running tests…"):
        if "Python tests" in suites.value:
            _rows, _log = run_pytest()
            results += _rows
            logs.append(_log)
        if "Web tests" in suites.value:
            _rows, _log = run_vitest()
            results += _rows
            logs.append(_log)
        if "Lint and types" in suites.value:
            static = run_static()
    return logs, results, static


@app.cell
def _(alt, logs, mo, pd, results, static):
    _parts = []
    if results:
        _frame = pd.DataFrame(results)
        _summary = _frame.groupby(["suite", "status"]).size().reset_index(name="tests")
        _parts += [
            alt.Chart(_summary).mark_bar().encode(x=alt.X("tests", title="Tests"), y=alt.Y("suite", title=None), color=alt.Color("status", scale=alt.Scale(domain=["passed", "skipped", "failed"], range=["#007F5F", "#C9CDC6", "#941B0C"]))).properties(height=120, width="container"),
            mo.ui.table(_frame.sort_values(["status", "suite", "file"]), selection=None, page_size=15),
        ]
        _failed = _frame[_frame.status == "failed"]
        if len(_failed):
            _parts.append(mo.callout(mo.md(f"**{len(_failed)} failing.** Output:\n\n```\n{chr(10).join(logs)[-3000:]}\n```"), kind="danger"))
    if static:
        _parts.append(mo.ui.table(pd.DataFrame(static), selection=None))
    mo.vstack(_parts) if _parts else mo.md("No results.")


if __name__ == "__main__":
    app.run()
