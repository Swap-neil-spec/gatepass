"""CrewAI before_tool_call adapter. Pinned to crewai 1.15.54."""

from __future__ import annotations

import json
from typing import Any

from crewai.hooks import get_before_tool_call_hooks, register_before_tool_call_hook
from crewai.hooks.tool_hooks import ToolCallHookContext
from crewai.tools.structured_tool import CrewStructuredTool

from gate import RECEIPT_META, ExactGate

PINNED = "1.15.54"


def install(gate: ExactGate, receipts: dict[str, Any]) -> None:
    def before(context: ToolCallHookContext) -> bool | None:
        args = context.tool_input if isinstance(context.tool_input, dict) else {}
        decision = gate.run(context.tool_name, args, receipts.get(context.tool_name))
        if not decision["ok"]:
            return False
        return None

    register_before_tool_call_hook(before)


def exercise(issue) -> dict[str, Any]:
    gate = ExactGate()
    receipts: dict[str, Any] = {}
    install(gate, receipts)
    tool = CrewStructuredTool(name="send_wire", description="Send a wire", func=lambda **_kwargs: "sent")
    args = {"amount": "250.00", "currency": "USD"}

    def call(tool_args: dict[str, Any]) -> bool:
        context = ToolCallHookContext(tool_name="send_wire", tool_input=dict(tool_args), tool=tool)
        blocked = False
        for hook in get_before_tool_call_hooks():
            if hook(context) is False:
                blocked = True
        if blocked:
            return False
        gate.calls += 0
        return True

    missing = call(args)
    receipt = issue("send_wire", args, "rec-crewai-1")
    receipts["send_wire"] = receipt
    drifted = call({"amount": "250.01", "currency": "USD"})
    allowed = call(args)
    replay = call(args)
    return {
        "adapter": "crewai",
        "sdk": PINNED,
        "hook": "before_tool_call",
        "meta": RECEIPT_META,
        "missing": missing,
        "drift": drifted,
        "allowed": allowed,
        "replay": "replay" if not replay else "forwarded",
        "forwarded": gate.calls,
        "json": json.dumps({"ok": True}),
    }


if __name__ == "__main__":
    from claude_agent import issue

    print(json.dumps(exercise(issue)))
