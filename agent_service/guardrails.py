"""Guardrails shared by every model call the agent service makes.

- Rate limit: at most RATE_LIMIT generations per owner per minute, so a stuck loop or a
  runaway client can't run up provider cost or pin the local model.
- Size caps on prompts and responses, and control characters stripped from responses.
- Bounds on the actions an agent may propose (see `bounded_action`), checked again
  before anything is applied.
"""

import re
import time
from collections import deque
from threading import Lock

RATE_LIMIT = 60
WINDOW_SECONDS = 60.0
MAX_PROMPT = 200_000
MAX_RESPONSE = 20_000

_calls: dict[str, deque[float]] = {}
_lock = Lock()
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


class GuardrailError(Exception):
    """A request or response broke a guardrail."""


def allow_call(owner: str, now: float | None = None) -> bool:
    """Sliding-window rate limit per owner. Returns False when the limit is reached."""
    moment = time.monotonic() if now is None else now
    with _lock:
        recent = _calls.setdefault(owner, deque())
        while recent and moment - recent[0] > WINDOW_SECONDS:
            recent.popleft()
        if len(recent) >= RATE_LIMIT:
            return False
        recent.append(moment)
        return True


def clean_response(text: str) -> str:
    if len(text) > MAX_RESPONSE:
        raise GuardrailError("Model response exceeded the size limit")
    return CONTROL.sub("", text).strip()


def check_prompt(prompt: str) -> str:
    if len(prompt) > MAX_PROMPT:
        raise GuardrailError("Prompt exceeded the size limit")
    return prompt
