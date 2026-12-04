from agent_service.progress import describe


def test_steps_are_plain_labels_without_figures():
    assert describe("observe", {"ledger": [{"view": "runway", "data": {"opening": 280.0}}]}) == {"agent": "Specialist", "text": "Read cash outlook"}
    assert describe("propose", {"candidates": [{}, {}, {}]})["text"] == "Proposed 3 plans; simulating them in parallel"
    assert describe("critique", {"fixed": False, "round": 2})["text"].endswith("(round 2)")
    assert describe("verifier", {"errors": ["$9"]})["text"].startswith("Sent the draft back")
    assert describe("simulate", {"outcomes": []}) is None
    # Figures never leak into progress rows.
    for step in [describe("assess", {"subscriptions": [{"id": "x", "monthly": 15.99}], "lowest": 280.0})]:
        assert "280" not in step["text"] and "15.99" not in step["text"]
