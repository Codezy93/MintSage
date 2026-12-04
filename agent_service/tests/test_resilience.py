"""Small local models often return malformed JSON or time out. Reviews must still finish."""

import asyncio
from uuid import uuid4

from langgraph.checkpoint.memory import InMemorySaver

from agent_service.tests.test_workflow import OWNER, reader
from agent_service.workflow import catalog, graph_for, verify


class EchoingModel:
    """Mimics a tiny model that echoes the JSON schema instead of answering."""

    def __init__(self):
        self.calls = 0

    def with_structured_output(self, schema):
        outer = self

        class Bound:
            async def ainvoke(self, prompt):
                outer.calls += 1
                return schema.model_validate({"properties": {"tool": {"type": "string"}}, "required": ["tool"]})

        return Bound()


def test_every_topic_finishes_with_verified_claims_when_the_model_output_is_invalid():
    async def run():
        for topic in ["cash", "recurring", "anomaly", "reconciliation", "scenario", "budget"]:
            model = EchoingModel()
            state = await graph_for(InMemorySaver(), reader, model, verified_owner=OWNER).ainvoke(
                {"owner": str(OWNER), "topic": topic, "trigger": "user", "ledger": []},
                {"configurable": {"thread_id": str(uuid4())}},
            )
            assert state["draft"], topic
            assert verify(state["draft"], catalog(state["ledger"])) == [], topic
            assert not state.get("errors"), topic
            assert "chose the statements" in state["messages"][-1], topic

    asyncio.run(run())
