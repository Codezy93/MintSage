"""Resolve a session-capable PostgreSQL connection for the API and worker."""

import os
import re
from pathlib import Path

import psycopg
from psycopg.conninfo import conninfo_to_dict, make_conninfo

SUPABASE_CA = Path(__file__).with_name("supabase-ca.crt")


def agent_dsn() -> str:
    override = os.getenv("AGENT_DATABASE_URL")
    if override:
        if override.startswith(("postgres://", "postgresql://")) and os.getenv("SUPABASE_PROJECT_REF"):
            return database_dsn(os.environ["SUPABASE_PROJECT_REF"], override)
        return override
    ref = os.environ["SUPABASE_PROJECT_REF"]
    host = os.environ["POSTGRES_POOLER_HOST"]
    # Supavisor uses the same host for transaction and session mode.
    url = make_conninfo(
        host=host,
        user=f"postgres.{ref}",
        password=os.environ["POSTGRES_PASSWORD"],
        port=5432,
        dbname="postgres",
    )
    return database_dsn(ref, url)


def database_dsn(ref: str, url: str) -> str:
    if not re.fullmatch("[a-z0-9]{20}", ref):
        raise ValueError("Invalid SUPABASE_PROJECT_REF")
    if url.startswith(("postgres://", "postgresql://")):
        # A literal percent in a password is invalid URI syntax. Preserve valid escapes.
        credentials, separator, address = url.rpartition("@")
        if separator:
            url = re.sub(r"%(?![0-9a-fA-F]{2})", "%25", credentials) + separator + address
    try:
        config = conninfo_to_dict(url)
    except psycopg.ProgrammingError:
        raise ValueError("Invalid AGENT_DATABASE_URL. URL-encode the database password.") from None
    host = str(config.get("host", ""))
    direct = host == f"db.{ref}.supabase.co" and config.get("user") == "postgres"
    pooler = (
        re.fullmatch(r"[a-z0-9-]+\.pooler\.supabase\.com", host)
        and config.get("user") == f"postgres.{ref}"
    )
    if (
        not (direct or pooler)
        or config.get("port", "5432") != "5432"
        or config.get("dbname") != "postgres"
    ):
        raise ValueError(
            "AGENT_DATABASE_URL must match the project and use the session pooler or direct port 5432"
        )
    if not config.get("password"):
        raise ValueError("Missing database password in AGENT_DATABASE_URL")
    # Build a new connection string to exclude hostaddr overrides and enforce verified TLS.
    return make_conninfo(
        host=host,
        user=config["user"],
        password=config["password"],
        dbname="postgres",
        port=5432,
        sslmode="verify-full",
        sslrootcert=str(SUPABASE_CA),
        connect_timeout=15,
    )
