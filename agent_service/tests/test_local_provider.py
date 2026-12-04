import asyncio
import json

import httpx
import pytest

from agent_service.local_provider import infer


@pytest.mark.parametrize(
    "provider,host,response",
    [
        ("ollama", "127.0.0.1", {"message": {"content": '{"ok":true}'}}),
        (
            "gemini",
            "generativelanguage.googleapis.com",
            {"candidates": [{"content": {"parts": [{"text": '{"ok":true}'}]}}]},
        ),
        (
            "openai",
            "api.openai.com",
            {"choices": [{"message": {"content": '{"ok":true}'}}]},
        ),
        (
            "claude",
            "api.anthropic.com",
            {"content": [{"type": "text", "text": '{"ok":true}'}]},
        ),
    ],
)
def test_structured_provider(provider, host, response):
    calls = []

    def accept(req):
        assert req.url.host == host
        assert "fixture-key" not in str(req.url)
        assert "fixture-key" not in req.content.decode()
        if provider == "ollama":
            if req.url.path == "/api/show":
                return httpx.Response(200, json={"model_info": {"general.architecture": "fixture"}})
            assert req.url.port == 11434
            assert "authorization" not in req.headers
        else:
            assert any("fixture-key" in v for v in req.headers.values())
        calls.append(req.url)
        return httpx.Response(200, json=response)

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(accept)) as client:
            result = await infer(
                client, provider, "model", "fixture-key", "Return JSON", True
            )
            assert json.loads(result) == {"ok": True}

    asyncio.run(run())
    assert len(calls) == 1


def test_model_pull_reports_progress_and_friendly_errors(monkeypatch):
    from agent_service import local_provider

    def stream(lines):
        def handler(request):
            return httpx.Response(200, content="\n".join(json.dumps(x) for x in lines).encode())
        return handler

    real_client = httpx.AsyncClient

    def run(lines):
        monkeypatch.setattr(local_provider.httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(stream(lines))))
        asyncio.run(local_provider._pull("demo:1b"))
        return local_provider.pulls["demo:1b"]

    ok = run([{"status": "pulling manifest"}, {"status": "downloading", "completed": 50, "total": 100}, {"status": "success"}])
    assert ok["done"] and ok["error"] is None and ok["completed"] == 50 and ok["status"] == "success"
    bad = run([{"status": "pulling manifest"}, {"error": "pull model manifest: file does not exist"}])
    assert bad["done"] and "couldn't find that model" in bad["error"]
