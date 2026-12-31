"""One-shot GitHub Actions setup for an existing MintSage Supabase project."""

import asyncio
import os
import re
import sys
from uuid import UUID

import httpx
import psycopg

from agent_service.db_config import database_dsn
from agent_service.runtime import setup
from initialize import migrate, pending_files


def lookup_owner(conn: psycopg.Connection, email: str) -> UUID | None:
    rows = conn.execute(
        "select id, email_confirmed_at is not null from auth.users "
        "where lower(email)=lower(%s) and deleted_at is null",
        (email,),
    ).fetchall()
    if not rows:
        return None
    if len(rows) != 1 or not rows[0][1]:
        raise ValueError(
            "Check the existing owner's email confirmation in Supabase Auth"
        )
    return UUID(str(rows[0][0]))


def create_owner(ref: str, email: str) -> UUID:
    key = os.environ.get("SUPABASE_SECRET_KEY", "")
    password = os.environ.get("MINTSAGE_OWNER_PASSWORD", "")
    if not key.startswith("sb_secret_") or len(password) < 16:
        raise ValueError(
            "For first sign-in setup provide SUPABASE_SECRET_KEY and MINTSAGE_OWNER_PASSWORD (16+ characters)"
        )
    response = httpx.post(
        f"https://{ref}.supabase.co/auth/v1/admin/users",
        headers={"apikey": key},
        json={"email": email, "password": password, "email_confirm": True},
        timeout=30,
        follow_redirects=False,
    )
    if response.status_code not in (200, 201):
        raise ValueError(
            f"Supabase Auth owner creation failed (HTTP {response.status_code}). Check Auth logs."
        )
    return UUID(response.json()["id"])


def verify(conn: psycopg.Connection, owner: UUID) -> None:
    result = conn.execute(
        """
        select exists(select 1 from public.users u join public.local_preferences p on p.owner_id=u.id
                      where u.id=%s and p.provider='gemini'),
               to_regprocedure('public.commit_transaction_sync(uuid,text,bigint,text,jsonb,text[])') is not null,
               to_regclass('agent_private.checkpoints') is not null,
               to_regclass('agent_private.store') is not null,
               not has_table_privilege('anon','public.credential_secrets','select'),
               not has_table_privilege('authenticated','public.credential_secrets','select')
        """,
        (owner,),
    ).fetchone()
    if not result or not all(result) or pending_files(conn):
        raise RuntimeError("Database or access checks failed")
    for table, trigger, function in [
        ("auth.users", "create_mintsage_profile", "public.create_signup_profile()"),
        ("public.transaction_sync_events", "agent_sync", "agent_private.queue_event()"),
        ("public.finance_events", "agent_signal", "agent_private.queue_event()"),
    ]:
        if not conn.execute(
            "select 1 from pg_trigger where tgrelid=to_regclass(%s) and tgname=%s "
            "and tgfoid=to_regprocedure(%s) and tgenabled in ('O','A')",
            (table, trigger, function),
        ).fetchone():
            raise RuntimeError(f"Missing or disabled trigger: {trigger}")


def run(apply: bool) -> None:
    ref = os.environ["SUPABASE_PROJECT_REF"]
    email = os.environ["MINTSAGE_OWNER_EMAIL"].strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError("Set MINTSAGE_OWNER_EMAIL to the verified owner address")
    dsn = database_dsn(ref, os.environ["AGENT_DATABASE_URL"])
    os.environ["AGENT_DATABASE_URL"] = dsn
    with psycopg.connect(dsn, autocommit=True) as conn:
        owner = lookup_owner(conn, email)
        files = pending_files(conn)
        print("Pending SQL files:", ", ".join(p.name for p in files) or "none")
        print(
            "Owner account:",
            "reuse confirmed account" if owner else "create confirmed account",
        )
        if not apply:
            return
        if owner is None:
            owner = create_owner(ref, email)
            if lookup_owner(conn, email) != owner:
                raise RuntimeError("Owner verification failed")
        os.environ["MINTSAGE_OWNER"] = str(owner)
        migrate()
        asyncio.run(setup())
        verify(conn, owner)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
        summary.write(
            f"### Supabase setup verified\n\n`SUPABASE_URL=https://{ref}.supabase.co`\n\n`MINTSAGE_OWNER={owner}`\n"
        )


def database_error(exc: psycopg.Error) -> str:
    # Never print a libpq diagnostic verbatim: it can contain a connection string.
    message = str(exc).lower()
    if "certificate" in message or "sslrootcert" in message:
        return "Database TLS verification failed. Check the pooler hostname and Supabase CA certificate."
    if "password authentication failed" in message or "invalid password" in message:
        return "Database authentication failed. Check the URL-encoded database password in AGENT_DATABASE_URL."
    if "tenant or user not found" in message:
        return "Check the session pooler hostname and postgres.PROJECT_REF username."
    if "timeout" in message or "network is unreachable" in message or "resolve" in message:
        return "Database unreachable. Check the session pooler hostname, port 5432 and network restrictions."
    return f"Database operation failed ({exc.sqlstate or 'connection'}). Check AGENT_DATABASE_URL and privileges."


if __name__ == "__main__":
    try:
        run(sys.argv[1:] == ["apply"])
    except psycopg.Error as exc:
        sys.exit(database_error(exc))
    except httpx.HTTPError:
        sys.exit("Could not reach the Auth admin endpoint. Check Supabase, then rerun.")
