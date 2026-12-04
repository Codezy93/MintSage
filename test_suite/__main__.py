"""Run the end-to-end test suite against a running MintSage stack.

    python -m test_suite                 # read-only checks
    python -m test_suite --write         # also switch models and start every Inbox review
    python -m test_suite --only inbox    # one area: stack, setup, ai, data, chat, inbox
    python -m test_suite --json build/test-suite.json

Exit code 1 if any check fails.
"""

import argparse
import json
import sys
import time
from dataclasses import asdict

from test_suite.checks import REGISTRY, Context, Result
from test_suite.client import App, unlock_code

COLOURS = {"pass": "\033[32m", "fail": "\033[31m", "skip": "\033[90m"}


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m test_suite", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base", default="http://127.0.0.1:3000")
    parser.add_argument("--write", action="store_true", help="run checks that change state (model switch, Inbox reviews)")
    parser.add_argument("--only", action="append", help="limit to an area; repeatable")
    parser.add_argument("--review-timeout", type=int, default=300, help="seconds to wait for each Inbox review")
    parser.add_argument("--json", help="write results to this file")
    args = parser.parse_args()

    ctx = Context(app=App(args.base), code=unlock_code(), write=args.write, review_timeout=args.review_timeout)
    results: list[Result] = []
    colour = sys.stdout.isatty()
    for area, name, fn in REGISTRY:
        if args.only and area not in args.only and area != "stack":
            continue
        start = time.monotonic()
        try:
            status, detail = fn(ctx)
        except Exception as exc:  # a crashing check is a failing check
            status, detail = "fail", f"{type(exc).__name__}: {exc}"
        result = Result(area, name, status, detail, round(time.monotonic() - start, 1))
        results.append(result)
        mark = f"{COLOURS[status]}{status.upper():4}\033[0m" if colour else status.upper()
        print(f"{mark}  [{area}] {name}" + (f" — {detail}" if detail else "") + f"  ({result.seconds}s)", flush=True)

    counts = {s: sum(r.status == s for r in results) for s in ("pass", "fail", "skip")}
    print(f"\n{counts['pass']} passed, {counts['fail']} failed, {counts['skip']} skipped")
    if args.json:
        with open(args.json, "w") as f:
            json.dump({"results": [asdict(r) for r in results], "counts": counts}, f, indent=2)
    return 1 if counts["fail"] else 0


if __name__ == "__main__":
    sys.exit(main())
