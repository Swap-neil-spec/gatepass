import inspect
import unittest

from gatepass.hooks import RECEIPT_META, call_with_exact_approval


class HookTests(unittest.IsolatedAsyncioTestCase):
    async def test_approved_receipt_is_attached(self) -> None:
        receipt = {"id": "rec-1", "result": "recorded"}
        seen: list[tuple[str, dict | None]] = []

        async def approver(name: str, arguments: dict, meta: dict | None = None) -> dict:
            seen.append((name, meta))
            return {"structuredContent": {"status": "approved", "verdict": "Valid", "receipt": receipt}}

        async def tool(name: str, arguments: dict, meta: dict | None = None) -> dict:
            seen.append((name, meta))
            return {"content": [{"type": "text", "text": "sent"}]}

        result = await call_with_exact_approval(
            tool=tool,
            approver=approver,
            name="send_wire",
            arguments={"amount": "250.00"},
            firm_id="sample-bd",
            agent_id="agent-desk",
            permit_id="permit-wire",
            case_ref="WIRE-4401",
            idempotency_key="idem-1",
            approver_label="J. Rivera",
        )
        self.assertEqual(result["content"][0]["text"], "sent")
        self.assertEqual(seen[0][0], "request_approval")
        self.assertEqual(seen[1][1][RECEIPT_META], receipt)

    async def test_denial_does_not_call_the_tool(self) -> None:
        async def approver(name: str, arguments: dict, meta: dict | None = None) -> dict:
            return {"structuredContent": {"status": "denied", "verdict": "Valid"}}

        async def tool(name: str, arguments: dict, meta: dict | None = None) -> dict:
            raise AssertionError("tool was called")

        result = await call_with_exact_approval(
            tool=tool,
            approver=approver,
            name="send_wire",
            arguments={"amount": "250.00"},
            firm_id="sample-bd",
            agent_id="agent-desk",
            permit_id="permit-wire",
            case_ref="WIRE-4401",
            idempotency_key="idem-2",
            approver_label="J. Rivera",
        )
        self.assertTrue(result["isError"])
        self.assertEqual(result["structuredContent"]["status"], "denied")

    def test_python_sdk_call_tool_accepts_meta(self) -> None:
        try:
            from mcp.client.session import ClientSession
        except ImportError:
            self.skipTest("mcp is not installed")
        self.assertIn("meta", inspect.signature(ClientSession.call_tool).parameters)


if __name__ == "__main__":
    unittest.main()
