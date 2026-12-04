# Notebooks

Interactive [marimo](https://marimo.io) notebooks for each part of MintSage. They are plain
Python files, so they diff and review like code, and each one also runs as a script.

| Notebook | What it covers |
| --- | --- |
| [`forecast_models.py`](forecast_models.py) | Synthetic spending series, its weekly pattern, the six forecast models at any origin, and the full held-out comparison from `forecasting/README.md` |
| [`testing.py`](testing.py) | Runs pytest, Vitest, ruff, mypy, ESLint and tsc from one place and shows every result in a table |
| [`benchmarking.py`](benchmarking.py) | Wall-clock timings for forecast model fits, every review topic and the cash-rescue planner (model doubles, so graph overhead only) |
| [`evals.py`](evals.py) | The 66-item labeled Q&A set, its offline and live reports, the agent workflow evaluation, and a FinQA runner |
| [`agents/review_specialists.py`](agents/review_specialists.py) | The review pipeline for each of the seven topics: tool reads, templated statements, retries, approval |
| [`agents/writer_verifier.py`](agents/writer_verifier.py) | Edit a claim and watch the verifier accept or reject it |
| [`agents/cash_rescue.py`](agents/cash_rescue.py) | The plan-act-reflect rescue planner: every simulated plan, the chosen one, a guardrail probe and approval |

## Run

From the repository root, with the project's Python environment:

```sh
python -m pip install -r notebooks/requirements.txt   # or: conda env create -f environment.yml
marimo edit notebooks/agents/cash_rescue.py     # interactive editor
marimo run notebooks/evals.py                   # read-only app
python notebooks/forecast_models.py             # run as a script
```

The testing and evals notebooks call `npx` for the web tests, so start marimo from a shell
where Node is on `PATH`. Database integration tests run only with `AGENT_TEST_POSTGRES` set.
The live FinQA run needs the agent service credentials, so it is enabled only when marimo
runs inside the agent container. Everything else runs offline on synthetic data and the test
suite's model doubles; no notebook calls a real model unless you start that run yourself.
