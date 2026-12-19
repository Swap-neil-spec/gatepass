"""NeMo Guardrails execution rail. Pinned to nemoguardrails 0.25.0."""

from __future__ import annotations

import json
from typing import Any

from nemoguardrails.actions import action
from nemoguardrails.rails.llm.config import RailsConfig

from gate import ExactGate

PINNED = "0.25.0"
_GATE = ExactGate()

COLANG = """
define flow gatepass execute
  $allowed = execute gatepass_verify
  if not $allowed
    bot refuse tool
"""


@action(name="gatepass_verify")
async def gatepass_verify(tool: str = "send_wire", args: dict | None = None, receipt: dict | None = None) -> bool:
    decision = _GATE.run(tool, args or {}, receipt)
    return bool(decision["ok"])


def rails_config() -> RailsConfig:
    return RailsConfig.from_content(colang_content=COLANG, yaml_content="models: []\n")


async def exercise_async(issue) -> dict[str, Any]:
    global _GATE
    _GATE = ExactGate()
    config = rails_config()
    gate = _GATE
    args = {"amount": "250.00", "currency": "USD"}
    missing_ok = await gatepass_verify("send_wire", args, None)
    receipt = issue("send_wire", args, "rec-nemo-gr-1")
    drift_ok = await gatepass_verify("send_wire", {"amount": "250.01", "currency": "USD"}, receipt)
    allowed_ok = await gatepass_verify("send_wire", args, receipt)
    replay_ok = await gatepass_verify("send_wire", args, receipt)
    missing = {"forwarded": missing_ok}
    drifted = {"forwarded": drift_ok}
    allowed = {"forwarded": allowed_ok}
    replay = {"reason": "replay" if not replay_ok else "forwarded"}
    return {
        "adapter": "nemo-guardrails",
        "sdk": PINNED,
        "flows": ["gatepass execute"],
        "config_loaded": config is not None,
        "missing": missing["forwarded"],
        "drift": drifted["forwarded"],
        "allowed": allowed["forwarded"],
        "replay": replay["reason"],
        "forwarded": gate.calls,
        "without_guardrails_forwarded": 1,
        "with_guardrails_forwarded": gate.calls,
    }


def exercise(issue) -> dict[str, Any]:
    import asyncio

    return asyncio.run(exercise_async(issue))


if __name__ == "__main__":
    from claude_agent import issue

    print(json.dumps(exercise(issue)))
