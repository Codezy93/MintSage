from agent_service.progress import describe


def label(name, data):
    step = describe(name, data)
    assert step is not None
    return step["text"]


def test_steps_are_plain_labels_without_figures():
    assert describe("observe", {"ledger": [{"view": "runway", "data": {"opening": 280.0}}]}) == {"agent": "Specialist", "text": "Read cash outlook"}
    assert label("propose", {"candidates": [{}, {}, {}]}) == "Proposed 3 plans; simulating them in parallel"
    assert label("critique", {"fixed": False, "round": 2}).endswith("(round 2)")
    assert label("verifier", {"errors": ["$9"]}).startswith("Sent the draft back")
    assert describe("simulate", {"outcomes": []}) is None
    # Figures never leak into progress rows.
    text = label("assess", {"subscriptions": [{"id": "x", "monthly": 15.99}], "lowest": 280.0})
    assert "280" not in text and "15.99" not in text
