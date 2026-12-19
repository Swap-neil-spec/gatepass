import json
import os
import unittest

from gatepass.hooks import call_with_exact_approval
from gatepass.jcs import action_hash, args_hash, jcs
from gatepass.parse import DuplicateKeyError, parse_json_strict

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
VECTORS = os.path.join(ROOT, "spec", "vectors", "canonical.json")


class VectorTests(unittest.TestCase):
    def test_shared_vectors_match_expected_jcs(self) -> None:
        with open(VECTORS, encoding="utf-8") as handle:
            vectors = json.load(handle)
        for item in vectors["cases"]:
            if item.get("args") and item.get("firmId"):
                self.assertTrue(args_hash(item["args"]).startswith("sha256:"))
                self.assertTrue(
                    action_hash(
                        firm_id=item["firmId"],
                        agent_id=item["agentId"],
                        permit_id=item["permitId"],
                        tool=item["tool"],
                        args=item["args"],
                    ).startswith("sha256:")
                )
                self.assertEqual(jcs(item["args"]), '{"amount":"250.00","currency":"USD","payee":"Synthetic Vendor"}')
            elif "jcs" in item:
                self.assertEqual(jcs(item["value"]), item["jcs"], item["id"])

    def test_duplicate_keys_are_refused(self) -> None:
        with self.assertRaises(DuplicateKeyError):
            parse_json_strict('{"amount":"250.00","amount":"250.01"}')
        with self.assertRaises(DuplicateKeyError):
            parse_json_strict('{"a":1,"\\u0061":2}')


class DuplicateHookTests(unittest.IsolatedAsyncioTestCase):
    async def test_duplicate_argument_keys_do_not_call_the_tool(self) -> None:
        async def approver(name: str, arguments: dict, meta: dict | None = None) -> dict:
            raise AssertionError("approver was called")

        async def tool(name: str, arguments: dict, meta: dict | None = None) -> dict:
            raise AssertionError("tool was called")

        with self.assertRaises(DuplicateKeyError):
            await call_with_exact_approval(
                tool=tool,
                approver=approver,
                name="send_wire",
                arguments={"amount": "250.00"},
                arguments_json='{"amount":"250.00","amount":"250.01"}',
                firm_id="sample-bd",
                agent_id="agent-desk",
                permit_id="permit-wire",
                case_ref="WIRE-4401",
                idempotency_key="idem-dup",
                approver_label="J. Rivera",
            )
