# Test suite

End-to-end checks against a running MintSage stack. Unit tests cover the code; this suite
covers what a person sees: unlocking, Setup, switching AI models, the chat assistant, subscription
detection, the forecast, and every Inbox review finishing.

```sh
docker compose up --build -d
python -m test_suite                 # read-only checks, about 20 seconds
python -m test_suite --write         # also switch models and back, and run all 8 Inbox reviews
python -m test_suite --only chat     # one area: stack, setup, ai, data, chat, inbox
python -m test_suite --json build/test-suite.json
```

It reads the unlock code from the web container (or `MINTSAGE_UNLOCK_CODE`) and talks to
`http://127.0.0.1:3000` (change with `--base`). It exits with code 1 when any check fails.

| Area | Checks |
| --- | --- |
| stack | Login page served; wrong unlock code rejected; correct code opens a session |
| setup | Plaid, bank and AI all set up; Home, Plan, Inbox and Settings open without redirecting to Setup |
| ai | Installed Ollama models listed and the selected one installed; the model answers a test prompt; `--write`: switch to another installed model and back, each passing its test |
| data | Transactions saved; subscriptions detected from repeating charges; the 30-day forecast runs; a what-if scenario simulates |
| chat | The assistant answers "how much did I spend at <your top merchant>" with the right figure; an injection attempt is refused without calling the model |
| inbox | The Inbox loads; `--write`: each review (cash, weekly, recurring, anomaly, reconciliation, scenario, budget, rescue) finishes instead of failing |

`--write` changes state: it adds reviews to your Inbox and briefly switches the AI model, then
restores the model you had.
