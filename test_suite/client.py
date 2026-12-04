"""HTTP client for the running web app, authenticated with the unlock code."""

import os
import subprocess

import httpx

UNLOCK_COMMAND = ["docker", "compose", "exec", "-T", "web", "sh", "-c", 'sed -n "s/^MINTSAGE_UNLOCK_TOKEN=//p" /run/mintsage/identity/session.env']


def unlock_code() -> str:
    """The unlock code from MINTSAGE_UNLOCK_CODE, or read from the web container."""
    if code := os.environ.get("MINTSAGE_UNLOCK_CODE"):
        return code
    result = subprocess.run(UNLOCK_COMMAND, capture_output=True, text=True, check=False)
    code = result.stdout.strip()
    if not code:
        raise SystemExit("Couldn't read the unlock code. Start the stack, or set MINTSAGE_UNLOCK_CODE.")
    return code


class App:
    def __init__(self, base: str = "http://127.0.0.1:3000"):
        # The web proxy accepts only this host and origin.
        self.base = base
        self.http = httpx.Client(base_url=base, timeout=240, follow_redirects=False, headers={"Origin": "http://127.0.0.1:3000"})

    def unlock(self, code: str) -> httpx.Response:
        return self.http.post("/api/local/session", json={"code": code})

    def get(self, path: str, **kw) -> httpx.Response:
        return self.http.get(path, **kw)

    def post(self, path: str, body: dict) -> httpx.Response:
        return self.http.post(path, json=body)

    def settings(self, body: dict) -> httpx.Response:
        return self.post("/api/local/settings", body)
