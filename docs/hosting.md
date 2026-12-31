# Deploy MintSage on Vercel

Use one Vercel project and one dedicated Supabase project. GitHub Actions sets up the schema. The production worker also checks for pending migrations on startup. This setup starts with an empty profile. It does not import existing financial records.

## 1. Prepare Supabase

1. Follow the [existing-project setup](supabase-terraform.md) to configure Auth, the owner account, SQL functions and tables. Disable the Data API in Supabase.
2. Copy MINTSAGE_OWNER from the workflow summary. Confirm that the integration's SUPABASE_URL matches the summary. Keep the GitHub and Vercel production origins identical.
3. With the [Supabase integration](https://supabase.com/docs/guides/integrations/vercel-marketplace), keep the automatically synced variables. Next.js reads SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and POSTGRES_URL. Python uses POSTGRES_POOLER_HOST, SUPABASE_PROJECT_REF and POSTGRES_PASSWORD for a verified TLS session connection on port 5432. GitHub Actions has a separate environment and still needs its own database secret.

Without the integration, set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY manually. Under Connect, copy both [PostgreSQL connection strings](https://supabase.com/docs/guides/database/connecting-to-postgres). URL-encode the password. DATABASE_URL overrides POSTGRES_URL and should be the transaction pooler URI on port 6543 without query parameters. AGENT_DATABASE_URL overrides the Python connection and should be the session pooler or direct URI on port 5432 with TLS verification.

## 2. Configure Vercel

Import the repository at [Vercel](https://vercel.com/new). Keep the **repository root** as the project root. The root configuration defines [Services](https://vercel.com/docs/services), [Daemons](https://vercel.com/docs/daemons) and [Schedules](https://vercel.com/docs/schedules). The worker uses one instance in iad1. Choose a region near the database if needed. Continuous workers consume provisioned memory even while idle.

Set the following **Production** values in Project Settings → Environment Variables. Use the private root .env as a worksheet. A clone only includes [.env.example](../.env.example). Never commit secrets, expose them with NEXT_PUBLIC_, or copy production credentials into previews.

| Variable | Value |
| --- | --- |
| MINTSAGE_ORIGIN | Canonical HTTPS production origin without a path or trailing slash, e.g. https://mint.example.com |
| MINTSAGE_OWNER | Supabase Auth user UUID |
| AGENT_SERVICE_SECRET | Random secret for authenticated calls between services |
| MINTSAGE_VAULT_KEY | Independent random encryption key of at least 32 characters |
| CRON_SECRET | Independent secret sent by Vercel to the bank sync endpoint |
| GEMINI_API_KEY | [Google AI Studio](https://aistudio.google.com/apikey) key, or enter it in Setup |
| PLAID_ENV | sandbox for testing, production for approved live access |
| PLAID_CLIENT_ID and PLAID_SECRET | Matching [Plaid keys](https://dashboard.plaid.com/developers/keys), or enter them in Setup |

For a new installation, generate each of the three secrets separately with `openssl rand -hex 32`. Reuse the existing values when redeploying. Replacing the vault key makes existing encrypted credentials unreadable. Credentials entered in Setup override environment values. Forgetting a saved credential leaves its environment fallback active.

## 3. Verify production

1. Deploy and check the worker logs for **MintSage database ready**. The daemon builds from [backend/Containerfile](../backend/Containerfile). The worker applies pending migrations, initializes LangGraph storage and polls for jobs. Preview deployments do not start the daemon.
2. Open /login at the configured origin and sign in as the owner. Other hosts are rejected. The session expires with the Supabase access token.
3. Link a Plaid Sandbox bank, then test Gemini in Setup. Check a forecast and request an Inbox review. Confirm the worker finishes the job.
4. Enable automatic bank updates if desired. Check the bank-sync schedule in Vercel. A successful check can do nothing when a sync is not due.
5. Sign out and confirm protected pages require sign-in.

The worker and server-side web routes call the canonical domain over HTTPS. Ensure deployment protection permits those service requests. Keep the backend authorization checks enabled. If the production domain changes, update MINTSAGE_ORIGIN and redeploy.
