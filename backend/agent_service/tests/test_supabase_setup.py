from uuid import uuid4

import httpx
import pytest
from psycopg.conninfo import conninfo_to_dict

import setup_supabase
from agent_service.db_config import SUPABASE_CA

REF = "abcdefghijklmnopqrst"
POOL = f"postgresql://postgres.{REF}:example@aws-0-us-east-1.pooler.supabase.com:5432/postgres"


def test_matching_session_pooler_enforces_tls():
    config = conninfo_to_dict(
        setup_supabase.database_dsn(REF, POOL + "?sslmode=disable")
    )
    assert config["sslmode"] == "verify-full"
    assert config["sslrootcert"] == str(SUPABASE_CA)
    assert SUPABASE_CA.is_file()
    assert config["user"] == f"postgres.{REF}"


@pytest.mark.parametrize(
    "url",
    [
        POOL.replace(REF, "a" * 20),
        POOL.replace("5432", "6543"),
        POOL.replace(".supabase.com", ".example.org"),
    ],
)
def test_reject_wrong_database(url):
    with pytest.raises(ValueError):
        setup_supabase.database_dsn(REF, url)


def test_create_owner_via_admin_api(monkeypatch):
    owner = uuid4()
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "sb_secret_fixture")
    monkeypatch.setenv("MINTSAGE_OWNER_PASSWORD", "fixture-for-testing-only")

    def post(url, headers, json, timeout, follow_redirects):
        assert url == f"https://{REF}.supabase.co/auth/v1/admin/users"
        assert headers == {"apikey": "sb_secret_fixture"}
        assert not follow_redirects
        assert json["email_confirm"] and json["email"] == "owner@example.org"
        return httpx.Response(200, json={"id": str(owner)})

    monkeypatch.setattr(httpx, "post", post)
    assert setup_supabase.create_owner(REF, "owner@example.org") == owner


def test_vercel_integration_uses_session_mode(monkeypatch):
    from agent_service.db_config import agent_dsn

    monkeypatch.delenv("AGENT_DATABASE_URL", raising=False)
    monkeypatch.setenv("SUPABASE_PROJECT_REF", REF)
    monkeypatch.setenv("POSTGRES_POOLER_HOST", "aws-0-us-east-1.pooler.supabase.com")
    monkeypatch.setenv("POSTGRES_PASSWORD", "test@with:/special%chars!")
    config = conninfo_to_dict(agent_dsn())
    assert config["user"] == f"postgres.{REF}"
    assert config["port"] == "5432"
    assert config["password"] == "test@with:/special%chars!"
    assert config["sslmode"] == "verify-full"
    monkeypatch.setenv("AGENT_DATABASE_URL", POOL)
    assert conninfo_to_dict(agent_dsn())["sslrootcert"] == str(SUPABASE_CA)


@pytest.mark.parametrize("password", ["percent%text", "percent%25text"])
def test_password_escaping(password):
    url = POOL.replace(":example@", f":{password}@")
    assert conninfo_to_dict(setup_supabase.database_dsn(REF, url))["password"] == "percent%text"
