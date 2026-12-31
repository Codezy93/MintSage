import asyncio
from datetime import date, timedelta
from importlib import import_module
from uuid import uuid4

import httpx


def test_vercel_routes(monkeypatch):
    owner = str(uuid4())
    monkeypatch.setenv("MINTSAGE_OWNER", owner)
    monkeypatch.setenv("AGENT_SERVICE_SECRET", "fixture")
    app = import_module("main").app

    async def check():
        headers = {"Authorization": "Bearer fixture", "X-MintSage-User": owner}
        body = {"currency": "USD", "user_dates": [
            (date(2026, 1, 1) + timedelta(days=i)).isoformat() for i in range(60)
        ], "user_expenses": list(range(60))}
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://example.org") as client:
            path = "/backend/projection/forecast"
            for endpoint in (path, "/backend/generate", "/backend/vault", "/backend/inbox"):
                assert (await client.post(endpoint)).status_code == 401
            response = await client.post(path, json=body, headers=headers)
            assert response.status_code == 200
            assert response.json()["forecast"] == (list(range(53, 60)) * 5)[:30]
            assert (await client.post("/backend/generate", json={}, headers=headers)).status_code == 422
            headers["X-MintSage-User"] = str(uuid4())
            assert (await client.post(path, json=body, headers=headers)).status_code == 401

    asyncio.run(check())
