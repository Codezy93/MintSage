"""Initialize the dedicated Supabase project before consuming production jobs."""

import asyncio
import os
from pathlib import Path
from uuid import UUID

import psycopg

from agent_service.db_config import agent_dsn
from agent_service.runtime import setup, worker

ROOT = Path(__file__).resolve().parent


def pending_files(conn: psycopg.Connection) -> list[Path]:
    files = [
        ROOT / "database/schema/users.sql",
        ROOT / "database/schema/plaid_tokens.sql",
        *sorted((ROOT / "database/migrations").glob("*.sql")),
    ]
    if conn.execute("select to_regclass('public.local_migrations')").fetchone() == (None,):
        return files
    # Numeric IDs survive changes to the descriptive suffix.
    applied = {row[0].split("_", 1)[0] for row in conn.execute("select name from public.local_migrations")}
    return [file for file in files if file.name.split("_", 1)[0] not in applied]


def migrate() -> None:
    owner = UUID(os.environ["MINTSAGE_OWNER"])
    with psycopg.connect(agent_dsn()) as conn:
        conn.execute("select pg_advisory_xact_lock(hashtext('mintsage-migrations'))")
        if not conn.execute("select 1 from auth.users where id=%s", (owner,)).fetchone():
            raise RuntimeError("Create the Supabase Auth owner before initializing")
        conn.execute("create table if not exists public.local_migrations(name text primary key)")
        for file in pending_files(conn):
            lines = [line for line in file.read_text().splitlines() if line.strip().lower() not in {"begin;", "commit;"}]
            conn.execute("\n".join(lines))
            conn.execute("insert into public.local_migrations values(%s)", (file.name,))
        conn.execute("""revoke all on public.local_migrations, public.users, public.plaid_tokens,
            public.transaction_sync_events, public.finance_plans, public.finance_events,
            public.finance_snapshots, public.local_preferences, public.credential_refs,
            public.bank_history, public.credential_secrets from public, anon, authenticated""")
        conn.execute("insert into public.local_preferences(owner_id) values(%s) on conflict do nothing", (owner,))


async def main():
    migrate()
    await setup()
    print("MintSage database ready")
    await worker()


if __name__ == "__main__":
    asyncio.run(main())
