# Hosted smoke tests

Use a dedicated test deployment with Plaid Sandbox. Export MINTSAGE_ORIGIN, MINTSAGE_TEST_EMAIL and MINTSAGE_TEST_PASSWORD in the test shell. The credentials must belong to the configured Supabase owner. Do not save the test password in Vercel.

From the repository root, run `python -m test_suite` to check sign-in, Setup, Gemini, transactions, planning, forecasts and Inbox. The Gemini test can consume API quota and updates the connection status.

- `python -m test_suite --only chat` runs the authentication and chat checks.
- `python -m test_suite --write` also creates eight Inbox reviews.
- `python -m test_suite --json build/test-suite.json` saves results to an existing directory.

A failed check returns exit code 1.
