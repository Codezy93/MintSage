"""Local credential and inference service shared by the web process and worker."""

import json
import os
import re
from threading import RLock
from typing import Literal
from urllib.parse import quote

import httpx
import psycopg
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from pydantic import BaseModel, Field, SecretStr
from starlette.concurrency import run_in_threadpool

router = APIRouter()
Provider = Literal["gemini", "openai", "claude", "ollama"]
memory: dict[tuple[str, str], str] = {}


VAULT_KEY_MISSING = "Restart MintSage with Docker Compose so its vault key is set"


def vault_key() -> str:
    """Key that seals remembered credentials. It lives only in the Compose identity volume."""
    key = os.environ.get("MINTSAGE_VAULT_KEY", "")
    if len(key) < 32:
        raise HTTPException(503, VAULT_KEY_MISSING)
    return key


class Vault(BaseModel):
    action: Literal["save", "read", "forget"]
    ref: str = Field(pattern=r"^(model/(gemini|openai|claude)|plaid/application|bank/[a-f0-9-]{36})$")
    value: SecretStr | None = None
    remember: bool = False


vault_lock = RLock()


def read_secret(owner: str, ref: str):
    with vault_lock, psycopg.connect(os.environ["AGENT_DATABASE_URL"]) as conn:
        row = conn.execute(
            "select remembered from public.credential_refs where owner_id=%s and ref=%s",
            (owner, ref),
        ).fetchone()
        if not row:
            return None
        if row[0]:
            try:
                sealed = conn.execute(
                    """select public.pgp_sym_decrypt(sealed, %s) from public.credential_secrets
                    where owner_id=%s and ref=%s""",
                    (vault_key(), owner, ref),
                ).fetchone()
            except psycopg.Error:
                # A replaced identity volume means a new key: the old secret can't be opened.
                return None
            return sealed[0] if sealed else None
        return memory.get((owner, ref))


@router.post("/vault")
def vault(command: Vault, request: Request):
    owner, ref = request.state.user_id, command.ref
    if command.action == "read":
        return {"value": read_secret(owner, ref)}
    with vault_lock, psycopg.connect(os.environ["AGENT_DATABASE_URL"]) as conn:
        if command.action == "save" and command.value:
            secret = command.value.get_secret_value()
            if command.remember:
                conn.execute(
                    """insert into public.credential_secrets values (%s,%s,public.pgp_sym_encrypt(%s,%s))
                    on conflict(owner_id,ref) do update set sealed=excluded.sealed""",
                    (owner, ref, secret, vault_key()),
                )
                memory.pop((owner, ref), None)
            else:
                conn.execute("delete from public.credential_secrets where owner_id=%s and ref=%s", (owner, ref))
                memory[owner, ref] = secret
            conn.execute(
                """insert into public.credential_refs values (%s,%s,%s)
                        on conflict(owner_id,ref) do update set remembered=excluded.remembered""",
                (owner, ref, command.remember),
            )
        else:
            memory.pop((owner, ref), None)
            conn.execute("delete from public.credential_secrets where owner_id=%s and ref=%s", (owner, ref))
            conn.execute(
                "delete from public.credential_refs where owner_id=%s and ref=%s",
                (owner, ref),
            )
    return {"saved": True}


class Generation(BaseModel):
    prompt: str = Field(min_length=1, max_length=200000)
    structured: bool = False
    # JSON schema for structured replies. Ollama enforces it while decoding, which keeps
    # small local models from echoing the schema back instead of answering.
    json_schema: dict | None = Field(default=None, alias="schema")


async def infer(client, provider, model, key, prompt, structured, schema=None):
    if not model or not re.fullmatch(r"[a-zA-Z0-9_.:/-]{1,150}", model):
        raise ValueError("Choose a model in Settings")
    messages = [{"role": "user", "content": prompt}]
    headers = {}
    if provider == "ollama":
        origin = (
            "http://ollama:11434"
            if os.getenv("MINTSAGE_COMPOSE") == "1"
            else "http://127.0.0.1:11434"
        )
        metadata = await client.post(origin + "/api/show", json={"model": model})
        metadata.raise_for_status()
        info = metadata.json()
        if (
            info.get("remote_model")
            or info.get("remote_host")
            or not info.get("model_info")
        ):
            raise ValueError("Select an installed local model")
        url = origin + "/api/chat"
        payload = {"model": model, "messages": messages, "stream": False}
        if structured:
            payload["format"] = schema or "json"
        payload["options"] = {"temperature": 0}
    elif not key:
        raise ValueError("Enter a key in Settings")
    elif provider == "openai":
        url = "https://api.openai.com/v1/chat/completions"
        headers = {"Authorization": "Bearer " + key}
        payload = {"model": model, "messages": messages}
        if structured:
            payload["response_format"] = {"type": "json_object"}
    elif provider == "claude":
        url = "https://api.anthropic.com/v1/messages"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
        payload = {"model": model, "messages": messages, "max_tokens": 2048}
    elif provider == "gemini":
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            + quote(model, safe="")
            + ":generateContent"
        )
        headers = {"x-goog-api-key": key}
        payload = {"contents": [{"parts": [{"text": prompt}]}]}
        if structured:
            payload["generationConfig"] = {"responseMimeType": "application/json"}
    else:
        raise ValueError("Unknown provider")
    response = await client.post(url, json=payload, headers=headers)
    response.raise_for_status()
    body = response.json()
    if provider == "ollama":
        return body["message"]["content"]
    if provider == "openai":
        return body["choices"][0]["message"]["content"]
    if provider == "claude":
        return "".join(
            part["text"] for part in body["content"] if part["type"] == "text"
        )
    return "".join(part["text"] for part in body["candidates"][0]["content"]["parts"])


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
    if not row:
        raise HTTPException(503, "Choose a provider and model in Settings")
    provider = row["provider"]
    try:
        key = (
            None
            if provider == "ollama"
            else await run_in_threadpool(read_secret, owner, "model/" + provider)
        )
        # Local models on a CPU can take minutes on a long prompt.
        async with httpx.AsyncClient(timeout=170, trust_env=False) as client:
            result = await infer(
                client, provider, row["model"], key, check_prompt(command.prompt), command.structured,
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
                (
                    "http://agent:8001"
                    if os.getenv("MINTSAGE_COMPOSE") == "1"
                    else "http://127.0.0.1:8001"
                )
                + "/generate",
                headers={
                    "Authorization": "Bearer " + os.environ["AGENT_SERVICE_SECRET"],
                    "X-MintSage-User": os.environ["MINTSAGE_OWNER"],
                },
                json={"prompt": prompt, "structured": True, "schema": schema},
            )
            response.raise_for_status()
            return self.schema.model_validate_json(response.json()["text"])


OLLAMA_NAME = re.compile(r"^[a-zA-Z0-9_.:/-]{1,150}$")


def ollama_origin() -> str:
    return "http://ollama:11434" if os.getenv("MINTSAGE_COMPOSE") == "1" else "http://127.0.0.1:11434"


@router.get("/models")
async def installed_models():
    """Models installed in the local Ollama server, for the Settings picker."""
    try:
        async with httpx.AsyncClient(timeout=10, trust_env=False) as client:
            response = await client.get(ollama_origin() + "/api/tags")
            response.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(503, "Ollama isn't reachable") from None
    return {
        "models": [
            {"name": m["name"], "size": m.get("size"), "modified": m.get("modified_at")}
            for m in response.json().get("models", [])
            if not m.get("remote_host")
        ]
    }


class Pull(BaseModel):
    model: str = Field(pattern=OLLAMA_NAME.pattern)


# Live state of each model download, read by Settings to show progress or the real error.
pulls: dict[str, dict] = {}


def _friendly(error: str) -> str:
    text = error.lower()
    if "not exist" in text or "not found" in text or "manifest" in text:
        return "Ollama couldn't find that model. Check the exact name on ollama.com/library."
    if "space" in text or "disk" in text:
        return "Not enough disk space for this model."
    if "connect" in text or "network" in text or "timeout" in text or "dial" in text:
        return "Couldn't reach the model library. Check the internet connection."
    return "The download failed: " + error[:160]


async def _pull(model: str) -> None:
    state = pulls[model] = {"status": "starting", "completed": 0, "total": 0, "error": None, "done": False}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(30, read=3600), trust_env=False) as client:
            async with client.stream("POST", ollama_origin() + "/api/pull", json={"model": model, "stream": True}) as response:
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    event = json.loads(line)
                    if event.get("error"):
                        state.update(error=_friendly(event["error"]), done=True)
                        return
                    state["status"] = event.get("status", state["status"])
                    if event.get("total"):
                        state.update(completed=event.get("completed", 0), total=event["total"])
                if response.status_code >= 400:
                    state.update(error=_friendly(f"HTTP {response.status_code}"), done=True)
                    return
        state.update(status="success", done=True)
    except (httpx.HTTPError, ValueError) as exc:
        state.update(error=_friendly(str(exc) or type(exc).__name__), done=True)


@router.get("/models/pulls")
async def pull_status():
    return {"pulls": pulls}


@router.post("/models/pull", status_code=202)
async def pull_model(command: Pull, background: BackgroundTasks):
    """Starts downloading a model in the background; poll /models/pulls for progress."""
    current = pulls.get(command.model)
    if current and not current["done"]:
        return {"pulling": command.model}
    pulls[command.model] = {"status": "starting", "completed": 0, "total": 0, "error": None, "done": False}
    background.add_task(_pull, command.model)
    return {"pulling": command.model}
