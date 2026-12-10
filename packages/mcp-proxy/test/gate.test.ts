import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePolicy, verifyDecisionChain, verifyDecisionRecord } from "@gatepass/kit";
import { encodeShareToken, payloadFromHash } from "../../../apps/verify/src/share.ts";
import { formatNote } from "../src/gate.ts";
import { decide, openGate } from "./support.ts";
import { encodeShareToken as proxyToken } from "../src/link.ts";
import { policyDocument } from "../src/policy.ts";

const NOW = "2026-11-09T15:00:00.000Z";
const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
const BOUND = { ...REFUND, caseRef: "ORD-1001" };

function gate() {
  return openGate();
}

test("a risky refund waits, then approves only the exact arguments", () => {
  const proxy = gate();
  const waiting = proxy.review({ tool: "issue_refund", args: REFUND, now: NOW });
  assert.equal(waiting.status, "challenge");
  assert.equal(waiting.record, null);
  assert.equal(waiting.forwardArgs, null);
  assert.equal(waiting.humanUrl, null);
  assert.doesNotMatch(waiting.message, /sha256:[0-9a-f]{64}/);
  assert.doesNotMatch(waiting.message, /[0-9a-f]{32}/);
  decide(proxy, "issue_refund", REFUND, "approve");

  const approved = proxy.review({ tool: "issue_refund", args: REFUND, now: NOW });
  assert.equal(approved.status, "approved", approved.message);
  assert.equal(approved.forwardArgs && JSON.stringify(approved.forwardArgs), JSON.stringify(REFUND));
  assert.equal(approved.record?.result, "would_have_sent");
  assert.equal(approved.record?.synthetic, false);
  assert.equal(approved.record?.signer, "ed25519");
  assert.equal(verifyDecisionRecord(approved.record).ok, true);
  assert.equal(verifyDecisionRecord(approved.record, { args: REFUND }).ok, true);
  assert.equal(verifyDecisionRecord(approved.record, { args: BOUND }).ok, true);
  assert.equal(verifyDecisionRecord(approved.record, { args: { ...BOUND, amount: "99.00" } }).errors.includes("args_mismatch"), true);
  assert.match(approved.verifyUrl ?? "", /^https:\/\/verify\.usegatepass\.com\/#gp=/);
  assert.match(approved.localUrl ?? "", /^http:\/\/127\.0\.0\.1:4173\/#gp=/);
  assert.equal(approved.brief?.ops.startsWith("Ops:"), true);
  assert.equal(approved.brief?.engineer.startsWith("Engineer:"), true);
  assert.equal(approved.brief?.approver.startsWith("Approver:"), true);
  assert.equal(formatNote(approved).includes("\u2014"), false);
  assert.doesNotMatch(formatNote(approved), /\bdemo\b/i);

  const decoded = payloadFromHash(new URL(approved.verifyUrl ?? "").hash);
  assert.equal(decoded, JSON.stringify(approved.record));
  assert.equal(proxyToken(decoded ?? ""), encodeShareToken(decoded ?? ""));
  assert.equal(verifyDecisionRecord(JSON.parse(decoded ?? "null")).ok, true);
});

test("deny does not forward, and a changed hash is an exact-args mismatch", () => {
  const proxy = gate();
  const wire = { transferRef: "WIRE-1001", amount: "10.00" };
  const waiting = proxy.review({ tool: "transfer_funds", args: wire, now: NOW });
  decide(proxy, "transfer_funds", wire, "deny");
  const denied = proxy.review({ tool: "transfer_funds", args: wire, now: NOW });
  assert.equal(denied.status, "denied");
  assert.equal(denied.reason, "denied");
  assert.equal(denied.forwardArgs, null);
  assert.equal(denied.record?.result, "denied");
  assert.equal(verifyDecisionRecord(denied.record).ok, true);

  const approvedGate = gate();
  approvedGate.review({ tool: "transfer_funds", args: wire, now: NOW });
  decide(approvedGate, "transfer_funds", wire, "approve");
  const mismatch = approvedGate.review({
    tool: "transfer_funds",
    args: { transferRef: "WIRE-1001", amount: "99.00" },
    now: NOW,
  });
  assert.equal(mismatch.status, "denied");
  assert.equal(mismatch.reason, "args_mismatch");
  assert.equal(mismatch.forwardArgs, null);
  assert.match(mismatch.message, /does not match/);
  assert.equal(verifyDecisionRecord(mismatch.record).ok, true);
});

test("a tampered record is not Valid, and hold runs only on a Valid record", () => {
  const proxy = gate();
  proxy.review({ tool: "issue_refund", args: REFUND, now: NOW });
  decide(proxy, "issue_refund", REFUND, "approve");
  const approved = proxy.review({ tool: "issue_refund", args: REFUND, now: NOW });
  assert.equal(approved.status, "approved", approved.message);
  assert.equal(approved.record?.result, "would_have_sent");
  assert.ok(approved.record);
  const tampered = { ...approved.record, result: "recorded" };
  assert.equal(verifyDecisionRecord(tampered).ok, false);
  const refused = proxy.hold(tampered, NOW);
  assert.equal(refused.ok, false);
  assert.match(refused.message, /Valid/);
  assert.equal(refused.record, null);

  const held = proxy.hold(approved.record, "2026-11-09T15:05:00.000Z");
  assert.equal(held.ok, true);
  assert.equal(held.record?.revokeStatus, "revoked");
  assert.equal(held.record?.result, "revoked");
  assert.equal(verifyDecisionRecord(held.record).ok, true);
  assert.equal(verifyDecisionRecord(held.record).callable, false);
  assert.equal(verifyDecisionChain([approved.record, held.record]).ok, true);
  const again = proxy.hold(held.record, "2026-11-09T15:06:00.000Z");
  assert.equal(again.ok, false);

  const empty = proxy.hold({}, NOW);
  assert.equal(empty.ok, false);
});

test("a quiet tool is recorded and forwarded, and a bad tool name is refused", () => {
  const proxy = gate();
  proxy.noteTools([{ name: "read_balance", inputSchema: { type: "object", properties: { label: { type: "string" } } } }]);
  const read = proxy.review({ tool: "read_balance", args: { label: "main" }, now: NOW });
  assert.equal(read.status, "approved");
  assert.equal(read.record?.result, "recorded");
  assert.deepEqual(read.forwardArgs, { label: "main" });
  assert.equal(verifyDecisionRecord(read.record).ok, true);

  const bad = proxy.review({ tool: "Issue-Refund", args: REFUND, now: NOW });
  assert.equal(bad.status, "denied");
  assert.equal(bad.reason, "tool_name");
  assert.equal(bad.record, null);
  assert.match(bad.message, /was not run/);
});

test("the proxy policy still denies the money effect", () => {
  const policy = parsePolicy(policyDocument("issue_refund", true, "2026-11-09"));
  assert.equal(policy.effects.money, "deny");
  assert.equal(policy.effects.delete, "deny");
  assert.equal(policy.effects.permission, "deny");
  assert.equal(policy.tools.issue_refund?.effect, "send");
  assert.match(policy.notes, /not legal advice/i);
});
