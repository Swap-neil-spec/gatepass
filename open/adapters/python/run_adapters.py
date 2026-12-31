"""Run every Python adapter and fail if any bypass forwards a tool call."""

from __future__ import annotations

import json
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
sys.path.insert(0, os.path.join(ROOT, "open/python/gatepass/src"))
sys.path.insert(0, os.path.dirname(__file__))
os.environ["GATEPASS_ROOT"] = ROOT
os.chdir(ROOT)

from claude_agent import exercise as claude_exercise
from crewai_hook import exercise as crew_exercise
from nemo_guardrails import exercise as guardrails_exercise
from nemo_toolkit import exercise as toolkit_exercise
from claude_agent import issue
import asyncio


def main() -> int:
    results = [
        asyncio.run(claude_exercise()),
        crew_exercise(issue),
        guardrails_exercise(issue),
        toolkit_exercise(issue),
    ]
    failed = []
    for row in results:
        if row.get("forwarded") != 1:
            failed.append(row["adapter"])
        if row.get("adapter") == "claude-agent-sdk-python":
            if row.get("denied") != "deny" or row.get("allowed") != "allow" or row.get("replay") != "deny" or row.get("drift") != "deny":
                failed.append(row["adapter"])
        else:
            if row.get("missing") or row.get("drift") or not row.get("allowed") or row.get("replay") != "replay":
                failed.append(row["adapter"])
    print(json.dumps({"results": results, "failed": failed, "bypasses": len(failed)}))
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
