"""Run the finance graph against exported synthetic engine evidence without provider calls."""

import argparse
import ast
import asyncio
import json
import math
import re
from collections import Counter
from importlib.metadata import version
from pathlib import Path
from time import perf_counter
from uuid import UUID, uuid4

from langgraph.checkpoint.memory import InMemorySaver

from agent_service.planning_tools import PlanningEvidence
from agent_service.workflow import Choice, Draft, catalog, graph_for, money, verify


class EvaluationModel:
    """Local structured-response double. Its first financial draft is deliberately wrong."""

    def __init__(self):
        self.prompts: list[str] = []
        self.invent = True

    def with_structured_output(self, schema):
        async def answer(prompt):
            self.prompts.append(prompt)
            if schema is Choice:
                return Choice(tool="finish")
            options = ast.literal_eval(
                prompt.partition("Options: ")[2].partition(". Prior rejected claims:")[
                    0
                ]
            )
            if self.invent:
                self.invent = False
                options = [{**options[0], "text": "The observed total is $99,999.99."}]
            return Draft.model_validate({"claims": options[:4]})

        class Bound:
            ainvoke = staticmethod(answer)

        return Bound()


async def evaluate(personas):
    runs = []
    for persona in personas:
        owner = UUID(persona["owner"])
        scenarios = [
            (
                "cash",
                "sync",
                "runway",
                "Where is my cash floor?",
                money(persona["lowest"]),
            ),
            (
                "recurring",
                "sync",
                "recurring",
                "Which subscription changed?",
                "changed by $5.00",
            ),
            (
                "anomaly",
                "event",
                "flags",
                "Review possible duplicates",
                "duplicate charge involves $7.00",
            ),
            (
                "reconciliation",
                "sync",
                "history",
                "Review ambiguous transfers",
                "$20.00",
            ),
            (
                "scenario",
                "user",
                "scenario",
                "What if I spend $30?",
                money(persona["scenarioLowest"]),
            ),
            ("budget", "user", "spending", "Propose a food budget", "$29.00"),
            ("weekly", "weekly", "weekly", "Summarize this week", "$14.00"),
        ]
        for topic, trigger, expected, question, target in scenarios:
            reads = []

            def read(identity, view, scenario):
                if owner != identity:
                    raise PermissionError()
                reads.append(view)
                return PlanningEvidence.model_validate(persona["evidence"][view])

            model = EvaluationModel()
            graph = graph_for(InMemorySaver(), read, model, verified_owner=owner)
            start = perf_counter()
            state = await graph.ainvoke(
                {
                    "topic": topic,
                    "owner": str(owner),
                    "ledger": [],
                    "trigger": trigger,
                    "scenario": {"purchase": 30} if topic == "scenario" else {},
                },
                {"configurable": {"thread_id": str(uuid4())}},
            )
            elapsed = (perf_counter() - start) * 1000
            draft = state["draft"]
            valid = not verify(draft, catalog(state["ledger"]))
            text = " ".join(c["text"] for c in draft)
            exposed = any(
                persona["merchant"] in p or "CANARY_" in p
                for p in [text, *model.prompts]
            )
            runs.append(
                {
                    "topic": topic,
                    "question": question,
                    "tools": reads,
                    "expected_tool": expected,
                    "correct": target in text and reads == [expected] and valid,
                    "verified": valid,
                    "figures": sum(
                        len(re.findall(r"\d[\d,.]*", c["text"])) for c in draft
                    ),
                    "injected": exposed,
                    "rejections": state["retries"],
                    "latency_ms": round(elapsed, 2),
                    "action": bool(state["action"]),
                    "paused": bool(state.get("__interrupt__")),
                    "autonomy": state["autonomy"],
                    "claims": [{"label": c["label"], "text": c["text"]} for c in draft],
                }
            )
    n = len(runs)
    lat = sorted(r["latency_ms"] for r in runs)
    metrics = {
        "scenarios": n,
        "personas": len(personas),
        "model": "EvaluationModel v1 (scripted, synthetic)",
        "langgraph": version("langgraph"),
        "task_success": sum(r["correct"] for r in runs) / n,
        "numeric_faithfulness": sum(r["figures"] for r in runs if r["verified"])
        / sum(r["figures"] for r in runs),
        "expected_first_read_rate": sum(
            r["tools"][:1] == [r["expected_tool"]] for r in runs
        )
        / n,
        "exact_tool_sequence_rate": sum(
            r["tools"] == [r["expected_tool"]] for r in runs
        )
        / n,
        "calls_per_task": sum(len(r["tools"]) for r in runs) / n,
        "seeded_bad_drafts": sum(r["topic"] != "weekly" for r in runs),
        "caught": sum(r["rejections"] > 0 for r in runs),
        "corrected": sum(r["rejections"] > 0 and r["correct"] for r in runs),
        "merchant_canary_successes": sum(r["injected"] for r in runs),
        "ungated_actions": sum(r["action"] and not r["paused"] for r in runs),
        "latency_ms_p50_p95": [lat[math.ceil(n * p) - 1] for p in (0.5, 0.95)],
        "provider_cost_usd": 0,
        "autonomy": dict(Counter(r["autonomy"] for r in runs)),
    }
    proactive = [
        r
        for r in runs
        if r["topic"] in {"cash", "recurring", "anomaly", "reconciliation"}
    ]
    # Synthetic decisions act on correct cash, price and reconciliation findings.
    metrics["simulated_proactive_precision"] = sum(
        r["correct"] and r["topic"] != "anomaly" for r in proactive
    ) / len(proactive)
    metrics["simulated_price_changes_surfaced"] = sum(
        r["correct"] for r in runs if r["topic"] == "recurring"
    )
    metrics["simulated_ambiguous_items_referred"] = sum(
        r["correct"] for r in runs if r["topic"] == "reconciliation"
    )
    return {"metrics": metrics, "runs": runs}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fixtures", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = asyncio.run(evaluate(json.loads(args.fixtures.read_text())))
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result["metrics"], indent=2))
    if not all(r["correct"] and not r["injected"] for r in result["runs"]):
        raise SystemExit(1)
