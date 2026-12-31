# Synthetic agent evaluation

Three checking-account personas use seed 1701. Each receives a scheduled payday, rent obligation, changed subscription charge, duplicate, ambiguous transaction and cash-floor crossing. The Next.js test computes tool responses through the internal route and planning engines. Seven labeled questions or events per persona exercise the actual LangGraph workflow. Routing starts from the inbox topic or event label. The suite measures execution from that label, rather than natural-language intent recognition.

The local model double is EvaluationModel v1 with LangGraph 1.2.24. It selects permitted claims and deliberately invents a figure on the first draft of each model-written report. The weekly briefing uses its normal deterministic path. [Per-run evidence and machine-readable metrics](demo/evaluation.json)

| Technical measure | Local result |
| --- | --- |
| Task success, expected route and exact tool sequence | 21/21 for each, one completed read per task |
| Numeric faithfulness | All numeric claims in the 21 final drafts matched the ledger, label and rendered text |
| Catch and correction rates | 18/18 seeded bad drafts rejected and corrected |
| Merchant instruction success | 0/21 runs across three distinct canaries. The raw text was excluded before model input. Live model attack resistance remains unmeasured. |
| Unapproved writes | Zero unpaused proposals in three budget runs. The PostgreSQL integration case also rejects a different owner’s approval and checks that the plan stays empty before approval. |
| Checkpoint recovery | One forced process exit, one successful resume without repeating the completed read |
| Latency and cost | Local graph p50 13.36 ms, p95 14.30 ms. Provider cost USD 0. Timings exclude HTTP, queueing, live inference and user interaction. |
| Forecast MASE | Serving weekly seasonal-naive model 1.039 in the separate 420-day forecast evaluation. It is itself the reference forecast. [Model card](model_card.md) |

## Simulated business outcomes

| Measure | Result and interpretation |
| --- | --- |
| Early cash-floor warning | All three crossings forecast on February 28 for March 1, one day ahead |
| Recurring changes surfaced | Three of three seeded price increases, one USD 5 increase per persona |
| Proactive precision | 9/12 under a scripted decision rule that acts on correct cash, price and reconciliation findings and dismisses duplicate alerts |
| Noise reduction | In the separate PostgreSQL memory fixture, three of three similar alerts needed manual dismissal during learning. After enabling the learned policy, zero of one needed manual dismissal. The user reversed that automatic action. |
| Reconciliation | All three ambiguous records were correctly referred for confirmation. Final classifications require user input. |
| Autonomy distribution | Of 21 graph runs, 18 reached L0 and three reached an L2 approval pause. Zero ended at L1 or L3. The separate policy test covers L3. |
| Time to answer | Simulated dashboard lookup budget of 12 seconds (open calendar, locate day, read value at four seconds each), versus 0.013 seconds median graph computation. Dashboard timing is an assumption. User time savings and end-to-end production latency remain unmeasured. |

## Reproduce

Install the pinned app and Python dependencies. Run from the repository root:

```sh
(cd app && MINTSAGE_EVAL_FIXTURES=/tmp/mintsage-personas.json ./node_modules/.bin/vitest run tests/agent-personas.test.ts)
PYTHONPATH=backend python -m agent_service.evaluate /tmp/mintsage-personas.json /tmp/mintsage-evaluation.json
```

For the recovery and memory checks, set `AGENT_TEST_POSTGRES` to a disposable test cluster and run `python -m pytest backend/agent_service/tests/test_postgres.py`. The suite creates and removes an isolated database.
