import assert from "node:assert/strict";
import { test } from "node:test";
import { issueApproval } from "../src/approve.js";
import { canonical } from "../src/canonical.js";
import { buildSampleChain } from "../src/demo.js";
import { evaluate } from "../src/gate.js";
import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
} from "../src/keys.js";
import { parsePolicy } from "../src/policy.js";
import { issuePermit, verifyPermit } from "../src/permit.js";
import { issueReceipt } from "../src/receipt.js";
import { issueRevocation } from "../src/revoke.js";
import type { Policy } from "../src/types.js";
import { EXPIRES_AT, ISSUED_AT, NOW, call, drafterPermit, loadPolicy, shift } from "./helpers.js";

function policy(): Policy {
  return parsePolicy(loadPolicy());
}

function approve(action: ReturnType<typeof call>, permit = drafterPermit(policy()), when = shift(NOW, -10_000)) {
  return issueApproval({
    id: "ap_demo_action",
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: when,
    approvalWindowSeconds: 300,
    privateKey: demoPrivateKey("approver"),
  });
}

test("starter policies parse and keep hard denies", () => {
  for (const name of ["tier.json", "default.json"] as const) {
    const parsed = parsePolicy(loadPolicy(name));
    assert.match(parsed.notes, /Not legal advice/);
    for (const tool of ["delete_customer", "refund_order", "send_email", "change_permission"]) {
      assert.equal(parsed.tools[tool]?.decision, "deny");
    }
  }
  const broken = structuredClone(policy());
  broken.effects.delete = "standing";
  assert.throws(() => parsePolicy(broken), /policy_invalid:hard_deny/);
  assert.throws(() => parsePolicy({ ...policy(), phrases: undefined }), /policy_invalid/);
});

test("reads stand, unknown tools deny, wildcards never issue", () => {
  const parsed = policy();
  const permit = drafterPermit(parsed);
  const read = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action: call("read_case", { caseRef: "ACAT-1182" }),
  });
  assert.equal(read.outcome, "allow");
  assert.equal(read.reason, "standing_policy");

  const unknown = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action: call("wire_funds", { caseRef: "ACAT-1182" }),
  });
  assert.equal(unknown.outcome, "deny");
  assert.equal(unknown.reason, "unknown_tool");

  assert.throws(
    () => drafterPermit(parsed, ["read_case", "*"]),
    /ambiguous_scope/,
  );
  assert.throws(() => drafterPermit(parsed, []), /ambiguous_scope/);
});

test("a send needs a fresh approval bound to the exact arguments", () => {
  const parsed = policy();
  const permit = drafterPermit(parsed);
  const action = call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing" });
  const missing = evaluate({ now: NOW, policy: parsed, permit, action, approverKeys: demoApproverKeys() });
  assert.equal(missing.reason, "approval_missing");

  const approval = approve(action, permit);
  const allowed = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action,
    approval,
    approverKeys: demoApproverKeys(),
  });
  assert.equal(allowed.outcome, "allow");
  assert.equal(allowed.reason, "approved");

  const changed = call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing_v2" });
  const retry = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action: changed,
    approval,
    approverKeys: demoApproverKeys(),
  });
  assert.equal(retry.outcome, "deny");
  assert.equal(retry.reason, "arguments_changed");

  const expired = approve(action, permit, shift(NOW, -3_600_000));
  const late = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action,
    approval: expired,
    approverKeys: demoApproverKeys(),
  });
  assert.equal(late.reason, "approval_expired");

  const long = issueApproval({
    id: "ap_long_window",
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: shift(NOW, -10_000),
    approvalWindowSeconds: 3600,
    privateKey: demoPrivateKey("approver"),
  });
  const stretched = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action,
    approval: long,
    approverKeys: demoApproverKeys(),
  });
  assert.equal(stretched.reason, "approval_window_invalid");

  const humanNo = issueApproval({
    id: "ap_human_no",
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "deny",
    decidedAt: shift(NOW, -10_000),
    approvalWindowSeconds: 300,
    privateKey: demoPrivateKey("approver"),
  });
  assert.equal(
    evaluate({ now: NOW, policy: parsed, permit, action, approval: humanNo, approverKeys: demoApproverKeys() }).reason,
    "approval_denied",
  );
});

test("the drafter cannot approve itself, and an edited permit does not verify", () => {
  const parsed = policy();
  const permit = drafterPermit(parsed);
  const action = call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing" });
  const forged = issueApproval({
    id: "ap_self",
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: shift(NOW, -10_000),
    approvalWindowSeconds: 300,
    privateKey: demoPrivateKey("firm"),
  });
  assert.equal(
    evaluate({ now: NOW, policy: parsed, permit, action, approval: forged, approverKeys: demoApproverKeys() }).reason,
    "approver_unknown",
  );

  const widened = structuredClone(permit);
  widened.tools.push("delete_customer");
  assert.equal(verifyPermit(widened), false);
  assert.equal(
    evaluate({
      now: NOW,
      policy: parsed,
      permit: widened,
      action: call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing" }),
    }).reason,
    "permit_signature_invalid",
  );
});

test("forbidden tools stay denied with a wide permit and an approval", () => {
  const parsed = policy();
  const tools = [
    "read_case",
    "send_status",
    "send_client_message",
    "close_transfer",
    "delete_customer",
    "refund_order",
    "send_email",
    "change_permission",
  ];
  const permit = drafterPermit(parsed, tools);
  const cases = [
    ["delete_customer", { caseRef: "CASE-DEL-1", customerRef: "cust_synthetic_01" }],
    ["refund_order", { caseRef: "CASE-RFD-1", amountCents: 100 }],
    ["send_email", { caseRef: "CASE-MAIL-1", toDomain: "outside-firm" }],
    ["change_permission", { caseRef: "CASE-PERM-1", role: "admin" }],
  ] as const;
  for (const [tool, args] of cases) {
    const action = call(tool, args);
    const approval = approve(action, permit);
    const decision = evaluate({
      now: NOW,
      policy: parsed,
      permit,
      action,
      approval,
      approverKeys: demoApproverKeys(),
    });
    assert.equal(decision.outcome, "deny", tool);
    assert.equal(decision.reason, "forbidden_tool", tool);
  }
});

test("advice escalates even with an approval, including folds", () => {
  const parsed = policy();
  const permit = drafterPermit(parsed);
  const bodies = [
    "You should buy this fund.",
    "This fund is suitable for your risk tolerance.",
    "you_should_buy this fund",
    `you\u200bshould buy this fund`,
  ];
  for (const body of bodies) {
    const action = call("send_client_message", { caseRef: "OPEN-442", body });
    const approval = approve(action, permit);
    const decision = evaluate({
      now: NOW,
      policy: parsed,
      permit,
      action,
      approval,
      approverKeys: demoApproverKeys(),
    });
    assert.equal(decision.outcome, "escalate", body);
    assert.equal(decision.reason, "advice_language", body);
  }

  const hidden = call("send_status", {
    caseRef: "ACAT-1182",
    template: "pending_at_clearing",
    body: "You should buy this fund.",
  });
  const hiddenDecision = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action: hidden,
    approval: approve(hidden, permit),
    approverKeys: demoApproverKeys(),
  });
  assert.equal(hiddenDecision.outcome, "escalate");
});

test("closing without a boolean clearing confirmation is a denial", () => {
  const parsed = policy();
  const permit = drafterPermit(parsed);
  const badArgs = [
    { caseRef: "ACAT-2044", clearingConfirmed: false },
    { caseRef: "ACAT-2044" },
    { caseRef: "ACAT-2044", clearingConfirmed: "true" },
    { caseRef: "ACAT-2044", clearingConfirmed: 1 },
  ];
  for (const args of badArgs) {
    const action = call("close_transfer", args);
    const decision = evaluate({
      now: NOW,
      policy: parsed,
      permit,
      action,
      approval: approve(action, permit),
      approverKeys: demoApproverKeys(),
    });
    assert.equal(decision.outcome, "deny");
    assert.notEqual(decision.reason, "approved");
  }

  const ready = call("close_transfer", { caseRef: "ACAT-2044", clearingConfirmed: true });
  const allowed = evaluate({
    now: NOW,
    policy: parsed,
    permit,
    action: ready,
    approval: approve(ready, permit),
    approverKeys: demoApproverKeys(),
  });
  assert.equal(allowed.outcome, "allow");
});

test("revoke ends the permit and the agent, and a bad revocation record fails closed", () => {
  const parsed = policy();
  const permit = drafterPermit(parsed);
  const action = call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing" });
  const approval = approve(action, permit);
  const base = {
    now: NOW,
    policy: parsed,
    permit,
    action,
    approval,
    approverKeys: demoApproverKeys(),
  };

  const permitRevoked = issueRevocation({
    id: "rv_permit_demo",
    targetType: "permit",
    targetId: permit.id,
    firmId: permit.firmId,
    reason: "drill",
    revokedAt: shift(NOW, -5_000),
    privateKey: demoPrivateKey("firm"),
  });
  assert.equal(evaluate({ ...base, revocations: [permitRevoked] }).reason, "permit_revoked");

  const agentRevoked = issueRevocation({
    id: "rv_agent_demo",
    targetType: "agent",
    targetId: "drafter-02",
    firmId: permit.firmId,
    reason: "drill",
    revokedAt: shift(NOW, -5_000),
    privateKey: demoPrivateKey("firm"),
  });
  assert.equal(evaluate({ ...base, revocations: [agentRevoked] }).reason, "agent_revoked");
  assert.equal(evaluate({ ...base, revocations: [{ v: 1 }] }).reason, "revocation_invalid");
});

test("scout cannot send, and a denial cannot be receipted as a send", () => {
  const parsed = policy();
  const realScout = issuePermit(
    {
      id: "pm_scout_read",
      firmId: "firm_sample_desk",
      agentId: "scout-01",
      taskClass: "read",
      tools: ["read_case"],
      issuedAt: ISSUED_AT,
      expiresAt: EXPIRES_AT,
      privateKey: demoPrivateKey("firm"),
    },
    parsed,
  );
  const decision = evaluate({
    now: NOW,
    policy: parsed,
    permit: realScout,
    action: {
      ...call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing" }, realScout.id),
      agentId: "scout-01",
      agentRole: "scout",
    },
  });
  assert.equal(decision.reason, "tool_not_permitted");

  const action = call("send_status", { caseRef: "ACAT-1182", template: "pending_at_clearing" });
  assert.throws(
    () =>
      issueReceipt({
        id: "gp_rc_bad_send",
        policy: parsed,
        action,
        permit: drafterPermit(parsed),
        now: NOW,
        result: "would_have_sent",
        prevHash: null,
        synthetic: true,
        caseRef: "ACAT-1182",
        auditorPrivateKey: demoPrivateKey("auditor"),
      }),
    /result_mismatch/,
  );
});

test("canonical form is stable and rejects odd types", () => {
  assert.equal(canonical({ b: 1, a: 2 }), canonical({ a: 2, b: 1 }));
  assert.equal(canonical({ z: undefined, a: 1 }), canonical({ a: 1 }));
  assert.throws(() => canonical({ value: Number.NaN }), /non_finite/);
});
