import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { issueApproval } from "../src/approve.js";
import { evaluate } from "../src/gate.js";
import { createGateway } from "../src/gateway.js";
import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
} from "../src/keys.js";
import { loadPlaybook } from "../src/playbook.js";
import { parsePolicy } from "../src/policy.js";
import { issuePermit } from "../src/permit.js";
import { issueRevocation } from "../src/revoke.js";
import type { ActionCall, Permit, Policy } from "../src/types.js";

const policyJson = JSON.parse(readFileSync(new URL("../policy/restricted.json", import.meta.url), "utf8")) as unknown;
const playbookJson = JSON.parse(readFileSync(new URL("../policy/playbook-restricted.json", import.meta.url), "utf8")) as unknown;
const tierJson = JSON.parse(readFileSync(new URL("../policy/tier.json", import.meta.url), "utf8")) as unknown;

const ISSUED = "2026-12-10T14:00:00.000Z";
const EXPIRES = "2026-12-17T22:00:00.000Z";
const NOW = "2026-12-10T15:02:00.000Z";

function policy(): Policy {
  return parsePolicy(policyJson);
}

function permit(parsed: Policy, tools?: string[]): Permit {
  return issuePermit(
    {
      id: "pm_restricted_ops",
      firmId: "firm_synthetic_bd",
      agentId: "pay_clerk_01",
      taskClass: "restricted_ops",
      tools: tools ?? ["read_exception_note", "submit_vendor_payment", "update_account_instruction", "enter_order"],
      issuedAt: ISSUED,
      expiresAt: EXPIRES,
      privateKey: demoPrivateKey("firm"),
    },
    parsed,
  );
}

function call(tool: string, args: Record<string, unknown>): ActionCall {
  return {
    firmId: "firm_synthetic_bd",
    firmLabel: "Synthetic Demo BD",
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    agentVersion: "v1.4",
    permitId: "pm_restricted_ops",
    tool,
    args,
  };
}

const payment = { caseRef: "PAY-4401", amount: "250.00", currency: "usd", destination: "acct_synthetic_vendor" };

function approve(action: ActionCall, signed: Permit) {
  return issueApproval({
    id: "ap_restricted_exact",
    action,
    permit: signed,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: "2026-12-10T15:01:50.000Z",
    approvalWindowSeconds: 300,
    privateKey: demoPrivateKey("approver"),
  });
}

test("the restricted playbook flags trading, payment, and account modification", () => {
  const playbook = loadPlaybook(playbookJson);
  const classes = playbook.tools.flatMap((tool) => (tool.systemClass ? [tool.systemClass] : []));
  assert.deepEqual(classes.sort(), ["account_modification", "payment", "trading"]);
  assert.equal(playbook.tools.find((tool) => tool.name === "read_exception_note")?.systemClass, undefined);
  const session = structuredClone(playbookJson) as { tools: Array<{ name: string; scope: string; systemClass?: string }> };
  const paymentTool = session.tools.find((tool) => tool.name === "submit_vendor_payment");
  assert.ok(paymentTool);
  paymentTool.scope = "session";
  assert.throws(() => loadPlaybook(session), /playbook_invalid/);
  paymentTool.scope = "once";
  paymentTool.systemClass = "wires";
  assert.throws(() => loadPlaybook(session), /playbook_invalid/);
});

test("a restricted class cannot stand on policy", () => {
  const parsed = policy();
  const broken = structuredClone(policyJson) as { tools: Record<string, { effect: string; decision?: string }> };
  delete broken.tools.submit_vendor_payment?.decision;
  broken.tools.submit_vendor_payment = { effect: "read" };
  assert.throws(
    () => createGateway({ policy: broken, playbook: playbookJson }),
    /restricted_class_policy/,
  );
  const signed = permit(parsed);
  const action = call("read_exception_note", { caseRef: "EXC-4400", note: "SYNTHETIC" });
  const standing = evaluate({ now: NOW, policy: parsed, permit: signed, action });
  assert.equal(standing.reason, "standing_policy");
  const forced = evaluate({ now: NOW, policy: parsed, permit: signed, action, systemClass: "payment" });
  assert.equal(forced.outcome, "deny");
  assert.equal(forced.reason, "restricted_class_approval_missing");
});

test("a restricted call needs an exact-arg human decision, and a hard deny still wins", () => {
  const parsed = policy();
  const signed = permit(parsed);
  const action = call("submit_vendor_payment", payment);
  const missing = evaluate({
    now: NOW,
    policy: parsed,
    permit: signed,
    action,
    systemClass: "payment",
    approverKeys: demoApproverKeys(),
  });
  assert.equal(missing.reason, "restricted_class_approval_missing");
  const approval = approve(action, signed);
  const allowed = evaluate({
    now: NOW,
    policy: parsed,
    permit: signed,
    action,
    approval,
    systemClass: "payment",
    approverKeys: demoApproverKeys(),
  });
  assert.equal(allowed.outcome, "allow");
  assert.equal(allowed.reason, "approved");
  const drifted = call("submit_vendor_payment", { ...payment, amount: "250.01" });
  const changed = evaluate({
    now: NOW,
    policy: parsed,
    permit: signed,
    action: drifted,
    approval,
    systemClass: "payment",
    approverKeys: demoApproverKeys(),
  });
  assert.equal(changed.reason, "arguments_changed");
  const revocation = issueRevocation({
    id: "rv_pay_clerk",
    targetType: "agent",
    targetId: "pay_clerk_01",
    firmId: "firm_synthetic_bd",
    reason: "operator_revoke",
    revokedAt: "2026-12-10T15:01:00.000Z",
    privateKey: demoPrivateKey("firm"),
  });
  const stopped = evaluate({
    now: NOW,
    policy: parsed,
    permit: signed,
    action,
    approval,
    revocations: [revocation],
    systemClass: "payment",
    approverKeys: demoApproverKeys(),
  });
  assert.equal(stopped.reason, "agent_revoked");

  const tier = parsePolicy(tierJson);
  const moneyPermit = issuePermit(
    {
      id: "pm_money_deny",
      firmId: "firm_demo_bd",
      agentId: "drafter-02",
      taskClass: "acat_status",
      tools: ["refund_order"],
      issuedAt: "2026-10-28T14:00:00.000Z",
      expiresAt: "2026-11-03T22:00:00.000Z",
      privateKey: demoPrivateKey("firm"),
    },
    tier,
  );
  const money = evaluate({
    now: "2026-10-28T18:02:14.000Z",
    policy: tier,
    permit: moneyPermit,
    action: {
      firmId: "firm_demo_bd",
      firmLabel: "Demo BD (synthetic)",
      agentId: "drafter-02",
      agentRole: "drafter",
      agentVersion: "v1.4",
      permitId: moneyPermit.id,
      tool: "refund_order",
      args: { caseRef: "PAY-4401" },
    },
    systemClass: "payment",
    approverKeys: demoApproverKeys(),
  });
  assert.equal(money.reason, "forbidden_tool");
});

test("the gateway denies a restricted call without a decision and stops it after revoke", async () => {
  const gateway = createGateway({
    policy: policyJson,
    playbook: playbookJson,
    namespace: "ns_synthetic_bd",
    firmId: "firm_synthetic_bd",
    firmLabel: "Synthetic Demo BD",
    issuedAt: ISSUED,
    expiresAt: EXPIRES,
    taskClass: "restricted_ops",
  });
  gateway.assignPlaybook("pay_clerk_01", "pb_synthetic_bd_restricted");
  let ran = 0;
  const denied = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool: "submit_vendor_payment",
    args: payment,
    now: NOW,
    execute: () => {
      ran += 1;
    },
  });
  assert.equal(denied.status, "denied");
  assert.equal(denied.reason, "restricted_class_approval_missing");
  assert.equal(denied.executed, false);
  const approved = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool: "submit_vendor_payment",
    args: payment,
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => {
      ran += 1;
      return { sent: false };
    },
  });
  assert.equal(approved.status, "done");
  assert.equal(approved.receipt?.result, "would_have_sent");
  assert.equal(approved.executed, true);
  const signed = issuePermit(
    {
      id: "pm_pay_clerk_01",
      firmId: "firm_synthetic_bd",
      agentId: "pay_clerk_01",
      taskClass: "restricted_ops",
      tools: ["read_exception_note", "submit_vendor_payment", "update_account_instruction", "enter_order"],
      issuedAt: ISSUED,
      expiresAt: EXPIRES,
      privateKey: demoPrivateKey("firm"),
    },
    policy(),
  );
  const approval = approve(
    {
      firmId: "firm_synthetic_bd",
      firmLabel: "Synthetic Demo BD",
      agentId: "pay_clerk_01",
      agentRole: "clerk",
      agentVersion: "v1.4",
      permitId: signed.id,
      tool: "submit_vendor_payment",
      args: payment,
    },
    signed,
  );
  const drifted = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool: "submit_vendor_payment",
    args: { ...payment, amount: "250.01" },
    now: "2026-12-10T15:03:00.000Z",
    priorApproval: approval,
    execute: () => {
      ran += 1;
    },
  });
  assert.equal(drifted.status, "denied");
  assert.equal(drifted.reason, "arguments_changed");
  assert.equal(drifted.executed, false);
  gateway.revokeAgent("pay_clerk_01", "2026-12-10T15:04:00.000Z");
  const stopped = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool: "submit_vendor_payment",
    args: payment,
    now: "2026-12-10T15:05:00.000Z",
    decision: "approve",
    presence: "webauthn_local",
    execute: () => {
      ran += 1;
    },
  });
  assert.equal(stopped.status, "denied");
  assert.equal(stopped.reason, "agent_revoked");
  assert.equal(stopped.executed, false);
  assert.equal(ran, 1);
});
