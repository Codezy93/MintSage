"""HTTPS smoke tests for a dedicated MintSage deployment."""

import os

import httpx


class App:
    def __init__(self):
        base = os.environ["MINTSAGE_ORIGIN"]
        if not base.startswith("https://"):
            raise ValueError("HTTPS required")
        self.http = httpx.Client(base_url=base, timeout=240, follow_redirects=False, headers={"Origin": base})

    def login(self) -> httpx.Response:
        return self.http.post("/api/account/session", json={
            "email": os.environ["MINTSAGE_TEST_EMAIL"], "password": os.environ["MINTSAGE_TEST_PASSWORD"],
        })

    def get(self, path: str, **kw) -> httpx.Response:
        return self.http.get(path, **kw)

    def post(self, path: str, body: dict) -> httpx.Response:
        return self.http.post(path, json=body)

    def settings(self, body: dict) -> httpx.Response:
        return self.post("/api/account/settings", body)
