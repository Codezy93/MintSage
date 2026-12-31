# Set up an existing Supabase project

Use [Configure existing Supabase](../.github/workflows/supabase.yml) with a dedicated MintSage project. It changes project-wide Auth settings and PostgreSQL TLS enforcement. It cannot create or delete a Supabase project or rotate the database password.

## 1. Prepare the project

Open your [Supabase dashboard](https://supabase.com/dashboard). Disable the Data API in the project settings. MintSage uses Supabase Auth and PostgreSQL connections directly. If the project contains existing application tables, back it up and check for name conflicts before applying.

## 2. Set GitHub environment values

Open [MintSage → Settings → Environments](https://github.com/Codezy93/MintSage/settings/environments) and create or select **production**. Restrict deployments to the default branch. Store credentials as environment secrets.

### Variables

| Name | Value |
| --- | --- |
| SUPABASE_PROJECT_REF | The 20-character project ID from Supabase Project Settings → General. For https://abcdefghijklmnopqrst.supabase.co use abcdefghijklmnopqrst. |
| MINTSAGE_ORIGIN | The production HTTPS origin, for example https://mint.example.com with no trailing slash. Use the same value in Vercel. |

### Secrets

| Name | Value |
| --- | --- |
| SUPABASE_ACCESS_TOKEN | [Personal access token](https://supabase.com/dashboard/account/tokens) for an account with permission to read project settings and change Auth and TLS. |
| AGENT_DATABASE_URL | In Supabase → Connect, copy the **Session pooler** PostgreSQL URI on port 5432. Replace the password placeholder with your URL-encoded database password. Encode a literal percent sign as `%25` exactly once. The workflow checks the project reference and verifies the hostname against the [Supabase database CA](https://supabase.com/docs/guides/platform/ssl-enforcement). |
| MINTSAGE_OWNER_EMAIL | An email address you control. The workflow reuses a confirmed account with this email and stops if it is unconfirmed. |

For an owner who does not yet exist, add two **first-run secrets**. The workflow creates a confirmed account without sending a verification email. Verify the address yourself before running apply.

| Name | Value |
| --- | --- |
| SUPABASE_SECRET_KEY | A dedicated server secret beginning with `sb_secret_` from Project Settings → API Keys. This is a privileged key. Keep it out of frontend code. |
| MINTSAGE_OWNER_PASSWORD | A unique initial login password of at least 16 characters. Keep a copy in your password manager. |

After successful creation, remove the two first-run secrets from GitHub and revoke the dedicated setup key in Supabase. Existing passwords are never changed. Alternatively, create the confirmed owner in Supabase Auth yourself and omit both secrets.

The workflow uses temporary Terraform state on the GitHub runner. Each run imports the project's live settings and deletes the temporary state and plan at exit. No Terraform Cloud account, organization ID, region or separate database password secret is needed.

## 3. Run the workflow

1. Once the workflow is on the default branch, open [Actions → Configure existing Supabase](https://github.com/Codezy93/MintSage/actions/workflows/supabase.yml).
2. Run **plan**. Verify the pending SQL filenames, whether an owner will be created, and the proposed Auth and TLS settings. Plan does not execute SQL migrations or create accounts.
3. Run **apply** on the same branch. It previews again, applies the settings, resolves the owner, runs migrations and checks the results. Settings, Auth and database changes are separate operations. If one fails, fix the cause and rerun. Applied SQL files are recorded in public.local_migrations.
4. Copy MINTSAGE_OWNER and SUPABASE_URL from the successful run summary into [Vercel production settings](hosting.md#2-configure-vercel). With the Vercel integration, verify the synced URL and keep its database and publishable-key values. Add the remaining app secrets there.

## What gets configured

- Terraform enables email sign-in, sets the Auth site URL, disables public signup, anonymous sign-in and phone sign-in, and enforces database TLS.
- The [setup script](../backend/setup_supabase.py) uses the same [migrations](../backend/database/migrations) as the production worker. It installs the finance tables, encrypted credential storage, access restrictions, PostgreSQL functions and triggers, then initializes LangGraph checkpoints and storage.
- Verification checks the owner profile, Gemini preferences, transaction sync function, signup and agent triggers, agent storage and browser-role restrictions on encrypted secrets.
- The application uses PostgreSQL functions and Vercel-hosted Python endpoints. There are no Supabase Edge Functions to deploy.

For future schema updates, add a migration with a unique numeric prefix and run plan and apply again. Keep the owner email stable. A different email selects a different profile.
