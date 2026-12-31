import marimo

__generated_with = "0.26.0"
app = marimo.App(width="medium", app_title="MintSage · Forecasting")


@app.cell
def _():
    import sys
    from pathlib import Path

    ROOT = Path(__file__).resolve().parents[1]
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    if str(ROOT / "backend") not in sys.path:
        sys.path.insert(0, str(ROOT / "backend"))

    import altair as alt
    import marimo as mo
    import numpy as np
    import pandas as pd
    import yaml

    from forecasting.evaluation import (
        MODELS,
        compare,
        folds,
        metrics,
        predict,
        synthetic,
    )

    CONFIG = yaml.safe_load((ROOT / "backend" / "forecasting" / "evaluation.yaml").read_text())
    return (
        CONFIG,
        MODELS,
        alt,
        compare,
        folds,
        metrics,
        mo,
        np,
        pd,
        predict,
        synthetic,
    )


@app.cell
def _(mo):
    mo.md("""
    # Forecasting service

    Explore the synthetic spending series and the six candidate models from
    `backend/forecasting/evaluation.py`: last value (baseline), weekly seasonal naive (served
    in the app), rolling mean, ARIMA, weekly SARIMA and LSTM. Everything here runs on
    synthetic data, the same generator the published evaluation uses.
    """)


@app.cell
def _(CONFIG, MODELS, mo):
    seed = mo.ui.number(start=1, stop=99999, value=CONFIG["seed"], label="Seed")
    days = mo.ui.slider(start=240, stop=600, step=30, value=CONFIG["days"], label="Days of history", show_value=True)
    chosen = mo.ui.multiselect(
        options=list(MODELS), value=["naive", "weekly", "arima", "sarima"], label="Models to plot"
    )
    mo.hstack([seed, days, chosen], justify="start", gap=2)
    return chosen, days, seed


@app.cell
def _(alt, days, mo, np, pd, seed, synthetic):
    series = synthetic(days.value, seed.value)
    frame = pd.DataFrame({"day": np.arange(len(series)), "spending": series})
    weekday = frame.assign(weekday=frame.day % 7).groupby("weekday").spending.mean().reset_index()
    mo.vstack(
        [
            mo.md(f"**{len(series)} days**, mean ${series.mean():.2f}/day, {np.mean(series == 0):.0%} zero-spend days"),
            alt.Chart(frame).mark_line(strokeWidth=1).encode(x="day", y=alt.Y("spending", title="USD")).properties(height=220, width="container"),
            alt.Chart(weekday).mark_bar().encode(x="weekday:O", y=alt.Y("spending", title="Mean USD")).properties(height=160, width="container", title="Weekly pattern (why SARIMA uses a 7-day season)"),
        ]
    )
    return (series,)


@app.cell
def _(CONFIG, folds, mo, series):
    origins = [len(train) for train, _ in folds(series, CONFIG)]
    origin = mo.ui.dropdown(options={str(o): o for o in origins}, value=str(origins[-1]), label="Forecast origin (day)")
    origin
    return (origin,)


@app.cell
def _(CONFIG, alt, chosen, metrics, mo, np, origin, pd, predict, series):
    _train, _actual = series[: origin.value], series[origin.value : origin.value + CONFIG["horizon"]]
    _rows, _scores = [], []
    _days = np.arange(origin.value, origin.value + len(_actual))
    _rows += [{"day": d, "value": v, "model": "actual"} for d, v in zip(_days, _actual)]
    for _name in chosen.value:
        _prediction = np.asarray(predict(_name, _train, CONFIG), dtype=float)
        _rows += [{"day": d, "value": v, "model": _name} for d, v in zip(_days, _prediction)]
        _score = metrics(_train, _actual, _prediction)
        _scores.append({"model": _name, "MAE": round(_score["mae"], 2), "RMSE": round(_score["mse"] ** 0.5, 2), "MASE": None if _score["mase"] is None else round(_score["mase"], 3)})
    _chart = (
        alt.Chart(pd.DataFrame(_rows))
        .mark_line()
        .encode(x="day", y=alt.Y("value", title="USD"), color="model", strokeDash=alt.condition("datum.model == 'actual'", alt.value([1, 0]), alt.value([5, 3])))
        .properties(height=280, width="container", title=f"{CONFIG['horizon']}-day forecasts from day {origin.value}")
    )
    mo.vstack([_chart, mo.ui.table(pd.DataFrame(_scores).sort_values("MAE"), selection=None)])


@app.cell
def _(mo):
    run_full = mo.ui.run_button(label="Run the full held-out comparison (≈15 s, includes LSTM)")
    run_full
    return (run_full,)


@app.cell
def _(CONFIG, compare, mo, pd, run_full):
    mo.stop(not run_full.value, mo.md("_Press the button to reproduce the published table._"))
    _results, _contrasts = compare(CONFIG, "final")
    _table = pd.DataFrame(
        [
            {
                "model": _name,
                "final MAE": round(_r["mae"], 2),
                "RMSE": round(_r["rmse"], 2),
                "MASE": None if _r["mase"] is None else round(_r["mase"], 3),
                "Δ vs baseline": None if _name not in _contrasts else round(_contrasts[_name]["mean_difference"], 2),
                "95% interval": None if _name not in _contrasts or not _contrasts[_name]["ci95"] else f"{_contrasts[_name]['ci95'][0]:.2f} to {_contrasts[_name]['ci95'][1]:.2f}",
            }
            for _name, _r in _results.items()
        ]
    ).sort_values("final MAE")
    mo.vstack([mo.md("Matches `backend/forecasting/README.md` when the seed and days are unchanged."), mo.ui.table(_table, selection=None)])


if __name__ == "__main__":
    app.run()
