"""Plain-language progress for a running agent graph, shown live in Alerts.

The worker streams each node's update and turns it into one short step. Only labels and
counts are written, never ledger figures, so progress rows carry no financial data.
"""

VIEWS = {
    "runway": "cash outlook",
    "recurring": "repeating charges",
    "flags": "unusual charges",
    "history": "balance history",
    "spending": "spending by category",
    "budgets": "budgets",
    "weekly": "the week",
    "goals": "goals",
    "scenario": "a what-if",
    "forecast": "the spending forecast",
}


def describe(node: str, update: object) -> dict | None:
    """One step for the Alerts timeline, or None for bookkeeping nodes."""
    u = update if isinstance(update, dict) else {}
    if node == "supervisor":
        return {"agent": "Supervisor", "text": "Picked the specialist for this check"}
    if node == "reason":
        tool = u.get("tool")
        if not tool or tool == "finish":
            return {"agent": "Specialist", "text": "Has enough evidence"}
        return {"agent": "Specialist", "text": f"Decided to read {VIEWS.get(str(tool), str(tool))}"}
    if node == "observe":
        ledger = u.get("ledger") or []
        view = ledger[-1].get("view") if ledger and isinstance(ledger[-1], dict) else None
        return {"agent": "Specialist", "text": f"Read {VIEWS.get(str(view), 'your data')}"} if view else None
    if node == "writer":
        return {"agent": "Writer", "text": "Drafted the findings"}
    if node == "verifier":
        errors = u.get("errors") or u.get("rejected") or []
        return {"agent": "Verifier", "text": "Sent the draft back: a figure didn't match" if errors else "Checked every figure against the evidence"}
    if node == "approval":
        return {"agent": "Approval", "text": "Waiting for your decision"}
    if node == "refuse":
        return {"agent": "Verifier", "text": "Stopped: the drafts kept failing checks"}
    if node == "assess":
        subs = len(u.get("subscriptions") or [])
        return {"agent": "Planner", "text": f"Assessed cash and {subs} pausable subscription{'s' if subs != 1 else ''}"}
    if node == "nothing":
        return {"agent": "Planner", "text": "Cash stays above the buffer; nothing to fix"}
    if node == "propose":
        n = len(u.get("candidates") or [])
        return {"agent": "Planner", "text": f"Proposed {n} plan{'s' if n != 1 else ''}; simulating them in parallel"}
    if node == "simulate":
        return None  # one per candidate; the critique step reports the batch
    if node == "critique":
        if u.get("fixed"):
            return {"agent": "Critic", "text": "Found a plan that works; picked the least effort"}
        return {"agent": "Critic", "text": f"No plan closes the gap yet; reflecting (round {u.get('round', '?')})"}
    return None
