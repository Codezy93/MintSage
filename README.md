# MintSage

MintSage helps one person review spending, forecast the next 30 days, and plan a budget. It links one bank through Plaid. Google Gemini handles questions and reviews. A deterministic weekly baseline produces forecasts.

[Set up Supabase](docs/supabase-terraform.md) · [Deploy on Vercel](docs/hosting.md) · [Environment template](.env.example) · [Planning](docs/financial-planning.md) · [Agent workflows](docs/agent-workflows.md)

## Architecture

| Directory | Purpose |
| --- | --- |
| [app](app) | Next.js dashboard, Supabase sign-in, Plaid and account APIs |
| [backend/agent_service](backend/agent_service) | Python API, Gemini calls, credential vault and LangGraph reviews |
| [backend/forecasting](backend/forecasting) | FastAPI forecast endpoint and offline model evaluation |
| [backend/database](backend/database) | Supabase PostgreSQL schema and ordered migrations |
| [infra/supabase](infra/supabase) | Terraform settings for existing Supabase Auth and database TLS |
| [evaluation](evaluation) | Synthetic ledgers, question sets and FinQA evaluation |
| [notebooks](notebooks) | Interactive experiments and reproducible benchmarks |
| [test_suite](test_suite) | Optional checks against a deployed test account |

[vercel.json](vercel.json) routes one production domain to Next.js and FastAPI. A Vercel daemon initializes the database and processes durable jobs. A schedule checks for bank updates every 15 minutes. Automatic sync runs only when enabled and at least an hour has passed since the last sync.

## Data and access

MintSage checks the Supabase user ID against one configured owner. Use a dedicated Supabase project with public signups disabled. Saved keys and bank tokens are encrypted with a separate vault key. Keep that key backed up.

Questions can send Google financial context including spending summaries, merchant names, dates, categories and amounts. Reviews use selected ledger evidence. The model cannot directly write a budget. The worker checks approval before applying changes. Test first with Plaid Sandbox and synthetic data.

## Development checks

Run from the repository root with Node.js, Python 3.14 and a virtual environment. The development requirements include CPU PyTorch for offline comparisons.

```sh
npm ci --prefix app
npm test --prefix app
npm run lint --prefix app
npm run build --prefix app -- --webpack
python -m pip install -r requirements-dev.txt
PYTHONPATH=backend python -m pytest -q backend evaluation/tests
ruff check backend evaluation notebooks test_suite
mypy backend evaluation test_suite
```

For PostgreSQL integration tests, set AGENT_TEST_POSTGRES to a disposable cluster where the test user can create databases and roles. The optional web sync test uses MINTSAGE_SYNC_TEST_URL and writes synthetic users into a migrated TLS test database. Never point either variable at production.

See the [forecast model card](docs/model_card.md), [agent evaluation](docs/agent-evaluation.md), [assistant data boundaries](docs/agent_card.md) and [hosted smoke tests](test_suite/README.md).
