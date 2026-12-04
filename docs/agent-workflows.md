# Agent service and inbox

Start the stack with `docker compose up --build -d`. The `initialize` service migrates the database and writes the profile and service credentials. A tested AI model is required; see the [installation guide](../README.md). The cash-rescue planner (`agent_service/rescue.py`) runs as its own graph: assess, propose, parallel simulate with `Send`, critique and reflect for up to three rounds, verify, then pause for approval.

Open **Agent inbox** to request reviews, approve or decline a proposed budget, confirm or dismiss findings, configure automatic duplicate dismissal, undo it, and inspect or forget saved facts and decisions. Sync changes create cash, recurring and reconciliation jobs. Saved floor and anomaly events create targeted jobs. The worker schedules a verified weekly briefing once per UTC calendar week per connected or planning user.

The model receives topic names, available read choices, candidate statements and ledger IDs. Each displayed claim must match its evidence, label and complete rendered text. USD figures use half-up rounding to cents and dates use ISO calendar dates. Three unsuccessful writing attempts end the report. No model tool can write a budget. The worker checks both the persisted approval decision and the resumed checkpoint before applying it.

Six scripted fixtures compared topic-scoped reads with a single agent given all read choices. Both produced the same verified claims on all six. The runtime uses one shared specialist loop with topic-specific permissions. Live Gemini performance remains unmeasured.

## Plaid Sandbox acceptance

Link a Sandbox Item in Settings and select **Sync now**. Changes queue jobs. Syncing again with an unchanged cursor should preserve the transaction and job counts. Hourly sync is opt-in.

Set `AGENT_TEST_POSTGRES` to a test cluster where the test role can create databases, then run `python -m pytest agent_service/tests`. The recovery test terminates a child worker and resumes its checkpoint in a second process.

Guided setup in Financial plan asks one question at a time about paydays, bills, goals, budgets and the cash floor. Review all answers and confirm to save each item. The regular editors remain available. Weekly briefings summarize seven UTC dates of posted spending and the next seven days of projected cash risk. They identify partial transaction coverage and unavailable balances.
