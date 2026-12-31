"""Encrypted credential and Gemini service shared by the web process and worker."""

import json
import os
import re
from typing import Literal
from urllib.parse import quote

import httpx
import psycopg
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr
from starlette.concurrency import run_in_threadpool

from agent_service.db_config import agent_dsn

router = APIRouter()


def origin() -> str:
    value = os.environ["MINTSAGE_ORIGIN"]
    if not re.fullmatch(r"https://[a-z0-9.-]+", value):
        raise ValueError("Expected HTTPS application origin")
    return value


def vault_key() -> str:
    key = os.environ.get("MINTSAGE_VAULT_KEY", "")
    if len(key) < 32:
        raise HTTPException(503, "Missing vault key")
    return key


class Vault(BaseModel):
    action: Literal["save", "read", "forget"]
    ref: str = Field(pattern=r"^(model/gemini|plaid/application|bank/[a-f0-9-]{36})$")
    value: SecretStr | None = None
    remember: Literal[True] = True


def read_secret(owner: str, ref: str):
    with psycopg.connect(agent_dsn()) as conn:
        conn.execute("set local search_path = pg_catalog, extensions, public")
        try:
            sealed = conn.execute(
                """select pgp_sym_decrypt(sealed, %s) from public.credential_secrets
                where owner_id=%s and ref=%s""",
                (vault_key(), owner, ref),
            ).fetchone()
        except psycopg.errors.ExternalRoutineInvocationException:
            return None
        return sealed[0] if sealed else None


@router.post("/vault")
def vault(command: Vault, request: Request):
    owner, ref = request.state.user_id, command.ref
    if command.action == "read":
        return {"value": read_secret(owner, ref)}
    with psycopg.connect(agent_dsn()) as conn:
        conn.execute("set local search_path = pg_catalog, extensions, public")
        if command.action == "save":
            if not command.value:
                raise HTTPException(422, "Missing credential")
            conn.execute(
                """insert into public.credential_secrets values (%s,%s,pgp_sym_encrypt(%s,%s))
                on conflict(owner_id,ref) do update set sealed=excluded.sealed""",
                (owner, ref, command.value.get_secret_value(), vault_key()),
            )
        else:
            conn.execute("delete from public.credential_secrets where owner_id=%s and ref=%s", (owner, ref))
            conn.execute("delete from public.credential_refs where owner_id=%s and ref=%s", (owner, ref))
    return {"saved": True}


class Generation(BaseModel):
    prompt: str = Field(min_length=1, max_length=200000)
    structured: bool = False
    json_schema: dict | None = Field(default=None, alias="schema")


async def infer(client, model, key, prompt, structured, schema=None):
    if not key or not re.fullmatch(r"gemini-[a-zA-Z0-9_.-]{1,143}", model):
        raise ValueError("Configure Google Gemini in Settings")
    url = "https://generativelanguage.googleapis.com/v1beta/models/" + quote(model, safe="") + ":generateContent"
    payload: dict[str, object] = {"contents": [{"parts": [{"text": prompt}]}]}
    if structured:
        config = {"responseMimeType": "application/json"}
        if schema:
            config["responseJsonSchema"] = schema
        payload["generationConfig"] = config
    response = await client.post(url, json=payload, headers={"x-goog-api-key": key})
    response.raise_for_status()
    parts = response.json()["candidates"][0]["content"]["parts"]
    text = "".join(part.get("text", "") for part in parts if not part.get("thought"))
    if not text.strip():
        raise ValueError("Gemini returned no text")
    return text


@router.post("/generate")
async def generate(command: Generation, request: Request):
    from agent_service.guardrails import (
        GuardrailError,
        allow_call,
        check_prompt,
        clean_response,
    )
    from agent_service.runtime import database

    owner = request.state.user_id
    if not allow_call(owner):
        raise HTTPException(429, "Too many AI requests. Wait a minute and try again.")
    async with database() as conn:
        row = await (
            await conn.execute(
                "select provider,model from public.local_preferences where owner_id=%s",
                (owner,),
            )
        ).fetchone()
    if not row or row["provider"] != "gemini":
        raise HTTPException(503, "Configure Google Gemini in Settings")
    try:
        key = await run_in_threadpool(read_secret, owner, "model/gemini")
        key = key or os.getenv("GEMINI_API_KEY")
        async with httpx.AsyncClient(timeout=170, trust_env=False) as client:
            result = await infer(
                client, row["model"], key, check_prompt(command.prompt), command.structured,
                command.json_schema,
            )
        result = clean_response(result)
        if command.structured:
            json.loads(result)
        return {"text": result}
    except GuardrailError as error:
        raise HTTPException(422, str(error)) from None
    except Exception:
        raise HTTPException(
            503, "Selected model unavailable or returned an invalid response"
        ) from None


class SelectedModel:
    def __init__(self, schema=None):
        self.schema = schema

    def with_structured_output(self, schema):
        return SelectedModel(schema)

    async def ainvoke(self, prompt):
        schema = self.schema.model_json_schema()
        fields = ", ".join(f'"{name}"' for name in schema.get("properties", {}))
        prompt += (
            f"\nReply with one JSON object with the fields {fields}, filled in with your answer. "
            f"It must validate against this JSON Schema; do not repeat the schema itself: {json.dumps(schema)}"
        )
        async with httpx.AsyncClient(timeout=180, trust_env=False) as client:
            response = await client.post(
                origin() + "/backend/generate",
                headers={
                    "Authorization": "Bearer " + os.environ["AGENT_SERVICE_SECRET"],
                    "X-MintSage-User": os.environ["MINTSAGE_OWNER"],
                },
                json={"prompt": prompt, "structured": True, "schema": schema},
            )
            response.raise_for_status()
            return self.schema.model_validate_json(response.json()["text"])
