"""Public-benchmark check of the selected model's financial numeric reasoning on FinQA.

FinQA (Chen et al., EMNLP 2021) pairs passages and tables from S&P 500 earnings reports
with questions whose answers are numbers. MintSage does not ship the dataset: download
`dataset/test.json` from https://github.com/czyssrs/FinQA (check its licence first),
then export the deployment origin and agent credentials and run

    python -m evaluation.finqa.evaluate test.json --sample 100

The score is execution accuracy: the model's number matches the gold `exe_ans` within
1% relative or 0.01 absolute (a percentage written as 12.5 matches 0.125). Yes/no answers
must match exactly. Questions go through the same agent-service guardrails as the app.
"""

import argparse
import json
import math
import os
import random
import re
from collections.abc import Callable
from pathlib import Path

import httpx

ANSWER = re.compile(r'"answer"\s*:\s*"?(-?[\d,]*\.?\d+|yes|no)"?', re.I)
NUMBER = re.compile(r"-?\d[\d,]*\.?\d*")


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text())


def sample(items: list[dict], n: int, seed: int) -> list[dict]:
    pool = [i for i in items if "qa" in i and "exe_ans" in i["qa"]]
    return random.Random(seed).sample(pool, min(n, len(pool)))


def table_text(table: list[list[str]]) -> str:
    return "\n".join(" | ".join(str(cell) for cell in row) for row in table)


def build_prompt(item: dict) -> str:
    return (
        "Answer the financial question using only the report excerpt and table.\n\n"
        "Text before the table:\n" + " ".join(item.get("pre_text", [])) + "\n\n"
        "Table:\n" + table_text(item.get("table", [])) + "\n\n"
        "Text after the table:\n" + " ".join(item.get("post_text", [])) + "\n\n"
        "Question: " + item["qa"]["question"] + "\n"
        'Reply with JSON only: {"answer": <number, or "yes" or "no">}. '
        "Give percentages as numbers without the % sign."
    )


def parse_answer(text: str) -> float | str | None:
    match = ANSWER.search(text)
    raw = match.group(1) if match else (NUMBER.findall(text) or [None])[-1]
    if raw is None:
        return None
    if raw.lower() in ("yes", "no"):
        return raw.lower()
    try:
        return float(raw.replace(",", ""))
    except ValueError:
        return None


def correct(predicted: float | str | None, gold: float | str) -> bool:
    if predicted is None:
        return False
    if isinstance(gold, str):
        return isinstance(predicted, str) and predicted == gold.lower()
    if isinstance(predicted, str):
        return False
    for candidate in (predicted, predicted / 100, predicted * 100):
        if math.isclose(candidate, gold, rel_tol=0.01, abs_tol=0.01):
            return True
    return False


def evaluate(items: list[dict], generate: Callable[[str], str]) -> dict:
    rows = []
    for item in items:
        try:
            reply = generate(build_prompt(item))
            predicted = parse_answer(reply)
            error = None
        except Exception as exc:  # a refused or failed call counts as wrong
            predicted, error = None, type(exc).__name__
        gold = item["qa"]["exe_ans"]
        rows.append({"id": item.get("id"), "gold": gold, "predicted": predicted, "correct": correct(predicted, gold), "error": error})
    hits = sum(r["correct"] for r in rows)
    return {"items": len(rows), "accuracy": hits / len(rows) if rows else None, "errors": sum(bool(r["error"]) for r in rows), "rows": rows}


def service_generate(prompt: str) -> str:
    """Calls the agent service as the profile owner, so the app's model and guardrails apply."""
    origin = os.environ["MINTSAGE_ORIGIN"] + "/backend"
    if not origin.startswith("https://"):
        raise ValueError("HTTPS required")
    response = httpx.post(
        origin + "/generate",
        json={"prompt": prompt, "structured": True},
        headers={"Authorization": "Bearer " + os.environ["AGENT_SERVICE_SECRET"], "X-MintSage-User": os.environ["MINTSAGE_OWNER"]},
        timeout=120,
        trust_env=False,
    )
    response.raise_for_status()
    return response.json()["text"]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    parser.add_argument("--sample", type=int, default=100)
    parser.add_argument("--seed", type=int, default=1701)
    parser.add_argument("--output", type=Path, default=Path("/tmp/finqa-report.json"))
    args = parser.parse_args()
    report = evaluate(sample(load(args.dataset), args.sample, args.seed), service_generate)
    args.output.write_text(json.dumps(report, indent=2))
    print(json.dumps({k: v for k, v in report.items() if k != "rows"}))


if __name__ == "__main__":
    main()
