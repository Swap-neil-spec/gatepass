"""Ask GatePass before an MCP tool call.

This module does not implement a second JSON canonicalizer. The TypeScript
hook canonicalizes with the shared RFC 8785 function. Pass the same argument
object you will send to the tool.

Matches mcp.client.session.ClientSession.call_tool in the Python MCP SDK 2.3,
which accepts meta= on the call. The receipt is stored at
meta['com.usegatepass/receipt'], the field GatePass Guard reads.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

RECEIPT_META = "com.usegatepass/receipt"

CallTool = Callable[..., Awaitable[Any]]
NeedsApproval = Callable[[str], bool]


async def call_with_exact_approval(
    *,
    tool: CallTool,
    approver: CallTool,
    name: str,
    arguments: dict[str, Any],
    firm_id: str,
    agent_id: str,
    permit_id: str,
    case_ref: str,
    idempotency_key: str,
    approver_label: str,
    needs_approval: NeedsApproval | None = None,
) -> Any:
    """Return the tool result, or a blocked result when approval is not Valid.

    tool and approver are async call_tool functions. Pass
    session.call_tool and the GatePass session's call_tool.
    """
    if needs_approval is not None and not needs_approval(name):
        return await tool(name, arguments)

    approval = await approver(
        "request_approval",
        {
            "firmId": firm_id,
            "agentId": agent_id,
            "permitId": permit_id,
            "tool": name,
            "args": arguments,
            "caseRef": case_ref,
            "idempotencyKey": idempotency_key,
            "approverLabel": approver_label,
        },
    )
    view = _structured(approval)
    receipt = view.get("receipt")
    if _is_error(approval) or view.get("status") != "approved" or view.get("verdict") != "Valid" or receipt is None:
        return {
            "isError": True,
            "structuredContent": {"status": view.get("status") or "blocked", "verdict": view.get("verdict")},
        }
    return await tool(name, arguments, meta={RECEIPT_META: receipt})


def _structured(result: Any) -> dict[str, Any]:
    if isinstance(result, dict):
        content = result.get("structuredContent")
        return content if isinstance(content, dict) else {}
    content = getattr(result, "structuredContent", None)
    if content is None:
        content = getattr(result, "structured_content", None)
    return content if isinstance(content, dict) else {}


def _is_error(result: Any) -> bool:
    if isinstance(result, dict):
        return bool(result.get("isError") or result.get("is_error"))
    return bool(getattr(result, "isError", False) or getattr(result, "is_error", False))
