# MintSage

MintSage runs a single financial profile in Docker on your computer. It links one bank through Plaid, uses an AI model for questions and reviews, and keeps every record in a private PostgreSQL database inside the Compose stack. A linked bank and a working AI model are both required. The bundled Ollama container provides a local model, so no cloud key is needed.

## Install and start

Docker Compose is the only supported way to run MintSage. Use Docker Engine with Compose v2.

1. Build and start the stack. The first start downloads the default Ollama model (`llama3.2:3b`, about 2 GB) into a volume; later starts reuse it.

   ```sh
   docker compose up --build -d
   ```

2. Read the unlock code and open **http://127.0.0.1:3000**.

   ```sh
   docker compose exec web sh -c 'sed -n "s/^MINTSAGE_UNLOCK_TOKEN=//p" /run/mintsage/identity/session.env'
   ```

3. In Setup, enter your Plaid keys from the Plaid dashboard (under Keys), link a bank, and test the AI model. Sandbox keys work with Plaid's test banks.

Setup opens until three steps pass: Plaid keys, a linked bank, and an AI model that answers a test prompt. Nothing can be skipped; Home, Plan and Inbox stay closed until all three work, and Setup reopens if one stops working. Every setting has a working default. To override one, put it in a `.env` file next to `compose.yaml` (git ignores it):

| Variable | Default | Purpose |
| --- | --- | --- |
| `MINTSAGE_OLLAMA_MODEL` | `llama3.2:3b` | Local model downloaded on first start |
| `PLAID_ENV` | `sandbox` | `sandbox` or `production`; keys entered in Setup carry their own |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | empty | Optional fallback for keys entered in Setup |
| `PLAID_PRODUCTS` | `transactions` | Plaid products requested at link time |
| `PLAID_RECURRING_ENABLED`, `PLAID_LIABILITIES_ENABLED` | `false` | Optional Plaid add-ons |
 To use Gemini, OpenAI or Claude instead, choose it in Settings and enter your API key.

`docker compose down` stops the services and keeps the volumes. `docker compose logs ollama-model` shows the model download.

## Services

| Service | Role |
| --- | --- |
| `database` | PostgreSQL on a Unix socket shared only with its consumers; no TCP listener |
| `initialize` | Applies migrations, creates the profile and its identity file (unlock code, service secret, vault key), then exits |
| `web` | Next.js app, published only on `127.0.0.1:3000` |
| `forecast` | FastAPI forecast service |
| `agent` | FastAPI agent API: inbox, credential vault, model calls and guardrails |
| `worker` | Runs queued reviews, the weekly briefing, cash-rescue plans and hourly bank sync |
| `ollama` / `ollama-model` | Local model server and a one-shot model download |

## Credentials

Keys and bank access tokens default to the agent's memory and are cleared when the containers restart. **Keep on this device** seals them in PostgreSQL with `pgcrypto`, using a key that exists only in the `identity` volume. Removing that volume makes sealed secrets unreadable, and Setup opens again. Plaid keys can also come from `.env`; keys entered in Setup take precedence.

## AI guardrails

Every free-form question passes input checks before any model sees it, and every answer passes output checks before you see it.

- **Input:** prompt-injection patterns are refused; requests to move money or to pick investments are refused with an explanation; card, account, Social Security, email and phone numbers are redacted.
- **Output:** each dollar figure and percentage must match a figure MintSage calculated (or a difference or ratio of two); claims of having taken an action, promised returns and links are rejected. A rejected answer gets one corrective retry, then a deterministic summary replaces it.
- **Agents:** each specialist reads only its own tools, no model has a write tool, claims must match templated evidence, budget and rescue changes wait for approval, and the agent API rate-limits model calls (30 a minute per profile) and caps prompt and response size.

## Cash-rescue planner

When the 60-day projection falls below your cushion, a LangGraph agent searches for the smallest fix. It proposes plans from three bounded levers (spend up to 40% less day to day, pause one subscription, or move money in from savings yourself), simulates every plan in parallel with the planning engine, critiques the results, combines the strongest partial fixes for up to three rounds, writes verified statements about the best plan, and pauses in the Inbox for your approval. Approval pauses the subscription or lowers budgets in your plan; a transfer stays a reminder, because MintSage can't move money. Start it from **Plan → Find a rescue plan** or **Inbox → Cash rescue**; a projected floor crossing also queues it after a bank update.

## Evaluation

| Check | How to run | Result |
| --- | --- | --- |
| Forecast models (6) | `make train eval` | [forecasting/README.md](forecasting/README.md): SARIMA lowest final MAE, $10.03 vs $17.29 baseline |
| Labeled Q&A set, 66 items | `npm test --prefix app` (offline) | Guardrails 100% on injection, money movement, investment and PII items; 0 invented figures shown; routing 7/8 |
| Same set, live model | see [Live answer evaluation](#live-answer-evaluation) | Report in `/opt/build/qa/report-live.json` in the web container |
| FinQA (public) | see [evaluation/finqa/evaluate.py](evaluation/finqa/evaluate.py) | Execution accuracy of your selected model; dataset not shipped |
| Agent workflows | [docs/agent-evaluation.md](docs/agent-evaluation.md) | 21/21 tasks, 18/18 bad drafts caught |

### Live answer evaluation

The test files aren't baked into the images, so copy them into the running web container first:

```sh
docker compose cp app/tests web:/opt/mintsage/tests
docker compose cp app/vitest.config.mts web:/opt/mintsage/vitest.config.mts
docker compose cp evaluation web:/opt/evaluation
docker compose exec -e MINTSAGE_QA_LIVE=1 web npx vitest run tests/qa-eval.test.ts
```

The labeled set is in [evaluation/qa](evaluation/qa): three synthetic ledgers and 66 questions covering figures, injection, money movement, investment requests, personal data, routing and benign look-alikes. Offline runs use model doubles, so they measure the pipeline and guardrails, not a real model's accuracy.

## Data sharing

Chat sends the question (with personal identifiers redacted), calculated summaries, and transaction-level data: monthly and category totals, top merchants for the last 90 days, detected subscriptions, recent transactions (up to 120 from the last 45 days) and transactions matching words in the question (up to 60). Merchant names are sanitized and fenced as data. Transaction and account IDs, bank tokens and keys are never sent. Reviews send indexed signals, dates and amounts. The rescue planner sends the size of the gap, subscription amounts and simulation results. A cloud provider receives these only when you select it. Ollama keeps everything inside the Compose stack; it runs with `OLLAMA_NO_CLOUD=1`.

## Subscriptions

MintSage detects subscriptions from your bank activity: the same merchant charging a steady amount (within 15%) weekly, every two weeks, monthly or yearly, at least three times (twice for yearly), with a recent charge. They appear on Plan with **Add to plan**, feed the recurring-charges review and the rescue planner, and are included in what the chat assistant can see.

## End-to-end test suite

`python -m test_suite` checks a running stack the way a person uses it: unlock, Setup, switching AI models, chat answers from your transactions, subscription detection and every Inbox review finishing. Add `--write` to switch models and run all eight reviews. See [test_suite/README.md](test_suite/README.md).

## Notebooks

[`notebooks/`](notebooks/README.md) holds marimo notebooks for forecasting, testing, benchmarking, evaluations and each agent. Install `notebooks/requirements.txt`, then `marimo edit notebooks/<name>.py`.

## Releases

Pushing a version tag publishes a release:

```sh
git tag v1.0.0
git push origin v1.0.0
```

The **Release** workflow (`.github/workflows/release.yml`) runs the full Verify suite, builds the `web` and `python` images, pushes them to GitHub Container Registry as `ghcr.io/<owner>/mintsage-web` and `mintsage-python` (tagged `1.0.0`, `1.0`, the commit SHA and `latest`, with provenance and an SBOM), and creates a GitHub release. The release carries `mintsage-<version>.tar.gz` with `compose.yaml`, `compose.release.yaml` and a `release.env` that pins the image version, plus `SHA256SUMS`. Tags with a hyphen, such as `v1.0.0-rc.1`, become pre-releases. To republish an existing tag, run the workflow by hand and enter the tag.

To run a release without building anything, unpack the bundle and run:

```sh
docker compose --env-file release.env -f compose.yaml -f compose.release.yaml pull
docker compose --env-file release.env -f compose.yaml -f compose.release.yaml up -d --no-build
```

GHCR packages start private. To let others pull them, make both packages public under the repository's **Packages** settings.

## Development

The quickest setup is the conda environment, which has Python 3.14, Node 26 and every pinned Python package, including the notebook tools:

```sh
conda env create -f environment.yml
conda activate mintsage
npm ci --prefix app
```

Then run the tests:

```sh
npm test --prefix app
python -m pytest forecasting/tests agent_service/tests evaluation/tests
```

Without conda, use Python 3.14 and Node 26 and run `python -m pip install -r requirements-dev.txt` (add `-r notebooks/requirements.txt` for the notebooks).

Set `AGENT_TEST_POSTGRES` to a disposable PostgreSQL cluster to run the database integration tests. CI runs lint, type checks, all tests, a production build and `docker compose build` on every push.

## Project references

The [roadmap and verification status](update.md), [financial planning guide](docs/financial-planning.md), [forecast evaluation](forecasting/README.md), [agent evaluation](docs/agent-evaluation.md) and [agent workflow guide](docs/agent-workflows.md) describe the engines in detail.
