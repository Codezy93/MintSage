# Dashboard assistant and forecast tool

| Component | Trigger and data | Current capability |
| --- | --- | --- |
| Dashboard assistant | After a successful dashboard forecast, then on each submitted question. Gemini receives the question, income, spending, net totals, average daily net, volatility and trend, statistics for up to five categories, and forecast mean and trend when available. | Explains calculated summaries and suggests actions. No write tools. |
| Forecast tool | A trusted caller binds a verified user UUID and a history loader before giving the tool to a model. It takes no model-generated arguments. | Returns the deterministic forecast, ledger ID, source references and assumption. Its own computation makes no Gemini call. |
| Planning tools and chat | The trusted caller binds the verified owner. The planner computes spending, budgets, runway, goals, subscriptions and hypothetical outcomes. | The two supported spending-change and pre-payday purchase questions return calculated evidence directly. Tool calls are read-only. |
| Anomaly investigator | On requested review, Gemini receives candidate indices, flag types, dates and amounts. | Selects candidates for human review. The planner displays the underlying computed evidence. |
| Agent inbox | Sync, weekly, threshold and user-requested reviews. Gemini selects from evidence-linked claims. | Verified findings, approved budgets, reversible duplicate dismissal and user-scoped memory. See the [workflow guide](agent-workflows.md). |

The HTTP service checks a shared credential and user UUID. The history loader
must scope database reads to that user. Raw tokens and bank accounts have no
place in a model prompt. Users can include personal data in their own questions.

The current assistant operates at the inform/suggest level. It cannot transfer
money, modify external accounts, or execute proposed budgets. Gemini can
misinterpret a category, follow misleading text, or produce unsupported numbers.
Deterministic verification of assistant prose is pending.

**Evaluation.** Two synthetic identities receive different fixture spending
histories. CI runs a mocked model call, checks the tool name and empty arguments,
then verifies all 30 values and the source and ledger fields. A separate test
confirms that a caller-supplied identity cannot change the user passed to storage. These checks exercise
the implemented tool path. Routing accuracy, numeric faithfulness of generated
prose, and multi-agent task success remain unmeasured. The manual live workflow
uses a selected Gemini model on synthetic inputs and incurs provider cost.

## Agent workflow data boundaries

The service binds its verified user to the graph. Each tool read checks that identity against the checkpoint and checks the specialist's permission. The finance endpoint authenticates the service and scopes the query to the trusted owner. Merchant names and descriptions stay in the finance engine. Writers receive evidence UUIDs, allowed claim text and rejected drafts for correction.

| Review | Fields permitted in candidate claims |
| --- | --- |
| Cash outlook and forecast | Projected low balance, floor-crossing date, dated forecast amount |
| Recurring charges | Monthly equivalent and matched price change |
| Anomaly and reconciliation | Signal type, posted amount and date |
| Scenario | Hypothetical projected low balance and floor-crossing date |
| Budget | Normalized category and reference spending amount |
| Weekly briefing and guided onboarding | Deterministic flows with no Gemini prompt |

The inbox trace shows participating agents, completed reads, rejected drafts, verifier outcome and recorded decisions. With server-side `MINTSAGE_LANGSMITH_EXPORT=1` and `LANGSMITH_API_KEY`, operational summaries go to the MintSage LangSmith project. The default is local tracing. Exported fields are the opaque run ID, times, topic, trigger, step names, status and counts.
