"""Claude Agent SDK PreToolUse adapter. Pinned to claude-agent-sdk 0.2.200."""

from __future__ import annotations

import asyncio
import json
import os
import subprocess
from typing import Any

from claude_agent_sdk import ClaudeAgentOptions, HookMatcher
from claude_agent_sdk.types import HookContext

from gate import RECEIPT_META, ExactGate

PINNED = "0.2.200"


def pre_tool_use(gate: ExactGate):
    async def hook(input_data: dict[str, Any], tool_use_id: str | None, context: HookContext) -> dict[str, Any]:
        del tool_use_id, context
        tool_input = input_data.get("tool_input") if isinstance(input_data.get("tool_input"), dict) else {}
        meta = tool_input.get("gatepass") if isinstance(tool_input.get("gatepass"), dict) else {}
        args = {key: value for key, value in tool_input.items() if key != "gatepass"}
        decision = gate.run(str(input_data.get("tool_name")), args, meta.get(RECEIPT_META))
        if not decision["ok"]:
            return {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": decision["reason"],
                }
            }
        return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "allow"}}

    return hook


def hook_options(gate: ExactGate) -> ClaudeAgentOptions:
    return ClaudeAgentOptions(hooks={"PreToolUse": [HookMatcher(hooks=[pre_tool_use(gate)])]})


def issue(tool: str, args: dict[str, Any], receipt_id: str) -> dict[str, Any]:
    env = os.environ.copy()
    raw = subprocess.check_output(
        ["node", "--import", "tsx", "open/adapters/python/issue_receipt.mjs", tool, json.dumps(args), receipt_id],
        cwd=os.environ.get("GATEPASS_ROOT", "."),
        env=env,
        text=True,
    )
    return json.loads(raw)["receipt"]


async def exercise() -> dict[str, Any]:
    gate = ExactGate()
    options = hook_options(gate)
    hook = options.hooks["PreToolUse"][0].hooks[0]
    args = {"amount": "250.00", "currency": "USD"}
    denied = await hook({"tool_name": "send_wire", "tool_input": args}, "tool-1", None)
    receipt = issue("send_wire", args, "rec-claude-py")
    allowed = await hook({"tool_name": "send_wire", "tool_input": {**args, "gatepass": {RECEIPT_META: receipt}}}, "tool-2", None)
    replay = await hook({"tool_name": "send_wire", "tool_input": {**args, "gatepass": {RECEIPT_META: receipt}}}, "tool-3", None)
    drift = await hook(
        {"tool_name": "send_wire", "tool_input": {"amount": "250.01", "currency": "USD", "gatepass": {RECEIPT_META: receipt}}},
        "tool-4",
        None,
    )
    return {
        "adapter": "claude-agent-sdk-python",
        "sdk": PINNED,
        "denied": denied["hookSpecificOutput"]["permissionDecision"],
        "allowed": allowed["hookSpecificOutput"]["permissionDecision"],
        "replay": replay["hookSpecificOutput"]["permissionDecision"],
        "drift": drift["hookSpecificOutput"]["permissionDecision"],
        "forwarded": gate.calls,
    }


if __name__ == "__main__":
    print(json.dumps(asyncio.run(exercise())))
