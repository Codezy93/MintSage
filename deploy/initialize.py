"""Prepare the Compose database: migrations, the single profile and its identity file.

Docker Compose is the only supported deployment. This runs once per `docker compose up`
as the `initialize` service, before the APIs, web app and worker start.
"""

import asyncio
import os
import secrets
from pathlib import Path
from uuid import uuid4

import psycopg

ROOT = Path(__file__).resolve().parents[1]
IDENTITY = Path(os.environ.get("MINTSAGE_IDENTITY_FILE", "/run/mintsage/identity/session.env"))


def migrate(dsn: str) -> None:
    """Apply schema files and migrations once each, in name order."""
    with psycopg.connect(dsn) as conn:
        conn.execute("create table if not exists public.local_migrations(name text primary key)")
        files = [
            ROOT / "database/schema/users.sql",
            ROOT / "database/schema/plaid_tokens.sql",
            *sorted((ROOT / "database/migrations").glob("*.sql")),
        ]
        if not conn.execute("select 1 from public.local_migrations limit 1").fetchone():
            conn.execute(
                """create role anon; create role authenticated; create role service_role;
                create schema auth; create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}');
                create function auth.uid() returns uuid language sql stable as 'select null::uuid';"""
            )
        for file in files:
            if conn.execute("select 1 from public.local_migrations where name=%s", (file.name,)).fetchone():
                continue
            lines = [line for line in file.read_text().splitlines() if line.strip().lower() not in {"begin;", "commit;"}]
            conn.execute("\n".join(lines))
            conn.execute("insert into public.local_migrations values(%s)", (file.name,))


def read_identity() -> dict[str, str]:
    if not IDENTITY.exists():
        return {}
    pairs = (line.split("=", 1) for line in IDENTITY.read_text().splitlines() if "=" in line)
    return {key: value for key, value in pairs}


def write_identity(owner: str) -> None:
    """Create secrets once; add any that an older identity file lacks (such as the vault key)."""
    settings = read_identity()
    defaults = {
        "MINTSAGE_OWNER": owner,
        "MINTSAGE_UNLOCK_TOKEN": secrets.token_urlsafe(24),
        "MINTSAGE_SESSION_TOKEN": secrets.token_urlsafe(32),
        "AGENT_SERVICE_SECRET": secrets.token_urlsafe(32),
        "MINTSAGE_VAULT_KEY": secrets.token_urlsafe(48),
    }
    changed = False
    for key, value in defaults.items():
        if not settings.get(key):
            settings[key] = value
            changed = True
    if changed:
        temporary = IDENTITY.with_suffix(".tmp")
        temporary.write_text("".join(f"{key}={value}\n" for key, value in settings.items()))
        temporary.replace(IDENTITY)


def main() -> None:
    os.umask(0o077)
    dsn = os.environ["AGENT_DATABASE_URL"]
    migrate(dsn)
    from agent_service.runtime import setup

    asyncio.run(setup())
    model = os.environ.get("MINTSAGE_OLLAMA_MODEL", "").strip()
    with psycopg.connect(dsn) as conn:
        row = conn.execute("select id from auth.users").fetchone() or conn.execute(
            "insert into auth.users(id) values(%s) returning id", (uuid4(),)
        ).fetchone()
        assert row is not None
        owner = row[0]
        # The bundled Ollama model is the default AI service; Setup still requires a passing test.
        conn.execute(
            """insert into public.local_preferences(owner_id,provider,model) values(%s,'ollama',%s)
            on conflict(owner_id) do nothing""",
            (owner, model),
        )
    write_identity(str(owner))


if __name__ == "__main__":
    main()
