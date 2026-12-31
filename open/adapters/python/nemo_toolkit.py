"""NVIDIA NeMo Agent Toolkit middleware. Pinned to nvidia-nat 1.10.0."""

from __future__ import annotations

import json
from typing import Any

from nat.builder.function import Function
from nat.cli.register_workflow import register_function
from nat.data_models.function import FunctionBaseConfig

from gate import ExactGate

PINNED = "1.10.0"


class GatePassFunctionConfig(FunctionBaseConfig, name="gatepass_gate"):
    tool_name: str = "send_wire"


def wrap_function(gate: ExactGate, receipts: dict[str, Any]):
    async def before(tool: str, args: dict[str, Any]) -> dict[str, Any]:
        return gate.run(tool, args, receipts.get(tool))

    return before


async def exercise_async(issue) -> dict[str, Any]:
    gate = ExactGate()
    receipts: dict[str, Any] = {}
    before = wrap_function(gate, receipts)
    args = {"amount": "250.00", "currency": "USD"}
    missing = await before("send_wire", args)
    receipt = issue("send_wire", args, "rec-nat-1")
    receipts["send_wire"] = receipt
    drifted = await before("send_wire", {"amount": "250.01", "currency": "USD"})
    allowed = await before("send_wire", args)
    replay = await before("send_wire", args)
    return {
        "adapter": "nemo-agent-toolkit",
        "sdk": PINNED,
        "registered": GatePassFunctionConfig.__name__,
        "function_type": Function.__name__,
        "register": register_function.__name__,
        "before": before.__name__,
        "missing": missing["forwarded"],
        "drift": drifted["forwarded"],
        "allowed": allowed["forwarded"],
        "replay": replay["reason"],
        "forwarded": gate.calls,
    }


def exercise(issue) -> dict[str, Any]:
    import asyncio

    return asyncio.run(exercise_async(issue))


if __name__ == "__main__":
    from claude_agent import issue

    print(json.dumps(exercise(issue)))
