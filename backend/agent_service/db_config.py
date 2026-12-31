"""Resolve a session-capable PostgreSQL connection for the API and worker."""

import os
import re

from psycopg.conninfo import conninfo_to_dict, make_conninfo


def agent_dsn() -> str:
    override = os.getenv("AGENT_DATABASE_URL")
    if override:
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
    config = conninfo_to_dict(url)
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
        sslrootcert="system",
        connect_timeout=15,
    )
