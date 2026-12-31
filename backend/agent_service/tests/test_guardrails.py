import pytest

from agent_service import guardrails
from agent_service.guardrails import (
    GuardrailError,
    allow_call,
    check_prompt,
    clean_response,
)


def test_rate_limit_slides_per_owner():
    guardrails._calls.clear()
    for i in range(guardrails.RATE_LIMIT):
        assert allow_call("alice", now=100.0 + i * 0.1)
    assert not allow_call("alice", now=104.0)
    assert allow_call("bob", now=104.0)  # limits are per owner
    assert allow_call("alice", now=100.0 + guardrails.WINDOW_SECONDS + 1)


def test_size_caps_and_control_characters():
    assert clean_response(" ok\x00\x07 ") == "ok"
    with pytest.raises(GuardrailError):
        clean_response("x" * (guardrails.MAX_RESPONSE + 1))
    with pytest.raises(GuardrailError):
        check_prompt("x" * (guardrails.MAX_PROMPT + 1))
