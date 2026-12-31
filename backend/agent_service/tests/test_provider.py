import asyncio
import json

import httpx
import pytest

from agent_service.provider import infer


@pytest.mark.parametrize("structured", [True, False])
def test_gemini_request(structured):
    schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}}

    def accept(req):
        assert str(req.url) == "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent"
        assert req.headers["x-goog-api-key"] == "fixture-key"
        assert b"fixture-key" not in req.content
        payload = json.loads(req.content)
        assert payload["contents"][0]["parts"] == [{"text": "Question"}]
        if structured:
            assert payload["generationConfig"] == {"responseMimeType": "application/json", "responseJsonSchema": schema}
        else:
            assert "generationConfig" not in payload
        parts = [{"thought": True, "text": "omit"}, {"text": '{"ok":true}'}]
        return httpx.Response(200, json={"candidates": [{"content": {"parts": parts}}]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(accept)) as client:
            result = await infer(client, "gemini-3.5-flash", "fixture-key", "Question", structured, schema)
            assert json.loads(result) == {"ok": True}

    asyncio.run(run())


@pytest.mark.parametrize("model,key", [("other-model", "key"), ("gemini-../invalid", "key"), ("gemini-3.5-flash", "")])
def test_invalid_config_fails_before_network(model, key):
    with pytest.raises(ValueError):
        asyncio.run(infer(None, model, key, "Question", False))
