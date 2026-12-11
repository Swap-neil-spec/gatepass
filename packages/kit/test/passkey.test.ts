import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { actionHash } from "../src/approve.js";
import { verifyDecisionRecord, type DecisionRecordDoc } from "../src/decision-record.js";
import { createGateway } from "../src/gateway.js";
import { DEMO_APPROVER_ID } from "../src/keys.js";
import {
  PASSKEY_PRODUCTION_RP_ID,
  actionParametersDigest,
  bindPasskeyDecision,
  createSoftwarePasskey,
  passkeyContext,
  verifyPasskeyDecision,
  type ExactAction,
} from "../src/passkey.js";

const policyJson = JSON.parse(readFileSync(new URL("../policy/restricted.json", import.meta.url), "utf8")) as unknown;
const playbookJson = JSON.parse(readFileSync(new URL("../policy/playbook-restricted.json", import.meta.url), "utf8")) as unknown;

const ISSUED = "2026-12-10T14:00:00.000Z";
const EXPIRES = "2026-12-17T22:00:00.000Z";
const PAYMENT = {
  caseRef: "PAY-4401",
  amount: "250.00",
  currency: "usd",
  destination: "acct_synthetic_vendor",
};
const ORDER = {
  caseRef: "ORD-4403",
  symbol: "SYNTH",
  side: "buy",
  quantity: "1",
};

async function approved(tool: string, args: Record<string, unknown>, now: string): Promise<DecisionRecordDoc> {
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
  const result = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool,
    args,
    now,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ sent: false }),
  });
  assert.equal(result.status, "done");
  const record = gateway.decisionDocs().find((doc) => doc.tool === tool);
  if (!record) throw new Error("missing record");
  return record;
}

function actionFor(record: DecisionRecordDoc, args: Record<string, unknown>): ExactAction {
  return {
    firmId: record.firmId,
    agentId: record.agentId,
    permitId: record.permitId,
    tool: record.tool,
    args,
  };
}

test("a passkey approval of the exact payment arguments verifies", async () => {
  const record = await approved("submit_vendor_payment", PAYMENT, "2026-12-10T15:02:00.000Z");
  const action = actionFor(record, PAYMENT);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const digest = actionParametersDigest(action);
  assert.equal(`sha256:${digest.hex}`, actionHash(action));
  assert.equal(record.actionHash, actionHash(action));
  const bound = bindPasskeyDecision(record, passkey.assertExactAction(action, record.id));
  const check = verifyPasskeyDecision(bound, action, [passkey.registration]);
  assert.deepEqual(check.errors, []);
  assert.equal(check.ok, true);
  assert.equal(bound.record.presence, "webauthn_local");
  assert.equal(bound.record.approverId, DEMO_APPROVER_ID);
  assert.equal(bound.assertion.parametersDigest, digest.hex);
});

test("a one cent drift in the payment amount fails the passkey check", async () => {
  const record = await approved("submit_vendor_payment", PAYMENT, "2026-12-10T15:02:00.000Z");
  const action = actionFor(record, PAYMENT);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const bound = bindPasskeyDecision(record, passkey.assertExactAction(action, record.id));
  const drifted = actionFor(record, { ...PAYMENT, amount: "250.01" });
  assert.notEqual(actionParametersDigest(action).hex, actionParametersDigest(drifted).hex);
  const check = verifyPasskeyDecision(bound, drifted, [passkey.registration]);
  assert.equal(check.ok, false);
  assert.ok(check.errors.includes("args_mismatch"));
  assert.ok(check.errors.includes("challenge_mismatch"));
  assert.equal(check.errors.includes("signature_mismatch"), false);
  assert.equal(check.errors.includes("revoked_key"), false);
});

test("a passkey assertion replayed for a different action fails", async () => {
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
  const paid = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool: "submit_vendor_payment",
    args: PAYMENT,
    now: "2026-12-10T15:02:00.000Z",
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ sent: false }),
  });
  const ordered = await gateway.invoke({
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    tool: "enter_order",
    args: ORDER,
    now: "2026-12-10T15:06:00.000Z",
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ sent: false }),
  });
  assert.equal(paid.status, "done");
  assert.equal(ordered.status, "done");
  const payment = gateway.decisionDocs().find((doc) => doc.tool === "submit_vendor_payment");
  const order = gateway.decisionDocs().find((doc) => doc.tool === "enter_order");
  if (!payment || !order) throw new Error("missing record");
  assert.notEqual(payment.id, order.id);
  const paymentAction = actionFor(payment, PAYMENT);
  const orderAction = actionFor(order, ORDER);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const paymentBound = bindPasskeyDecision(payment, passkey.assertExactAction(paymentAction, payment.id));
  assert.equal(verifyDecisionRecord(order, { args: ORDER }).ok, true);
  const replayed = bindPasskeyDecision(order, paymentBound.assertion);
  const check = verifyPasskeyDecision(replayed, orderAction, [passkey.registration]);
  assert.equal(check.ok, false);
  assert.ok(check.errors.includes("challenge_mismatch"));
  assert.ok(check.errors.includes("decision_mismatch"));
  assert.equal(check.errors.includes("signature_mismatch"), false);
});

test("a nonce after the action hash still binds the exact payment", async () => {
  const record = await approved("submit_vendor_payment", PAYMENT, "2026-12-10T15:02:00.000Z");
  const action = actionFor(record, PAYMENT);
  const nonce = new Uint8Array(16).fill(9);
  const challenge = actionParametersDigest(action).bytes;
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const bound = bindPasskeyDecision(record, passkey.assertExactAction(action, record.id, nonce));
  const signed = Buffer.from(bound.assertion.clientDataJSON, "base64url");
  const client = JSON.parse(signed.toString("utf8")) as { challenge: string };
  const raw = Buffer.from(client.challenge, "base64url");
  assert.equal(raw.length, challenge.length + nonce.length);
  assert.equal(Buffer.compare(raw.subarray(0, challenge.length), Buffer.from(challenge)), 0);
  assert.equal(Buffer.compare(raw.subarray(challenge.length), Buffer.from(nonce)), 0);
  const check = verifyPasskeyDecision(bound, action, [passkey.registration]);
  assert.deepEqual(check.errors, []);
  const drifted = actionFor(record, { ...PAYMENT, amount: "250.01" });
  const moved = verifyPasskeyDecision(bound, drifted, [passkey.registration]);
  assert.equal(moved.ok, false);
  assert.ok(moved.errors.includes("challenge_mismatch"));
  assert.ok(moved.errors.includes("args_mismatch"));
});

test("a revoked approver passkey fails", async () => {
  const record = await approved("submit_vendor_payment", PAYMENT, "2026-12-10T15:02:00.000Z");
  const action = actionFor(record, PAYMENT);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const bound = bindPasskeyDecision(record, passkey.assertExactAction(action, record.id));
  const active = verifyPasskeyDecision(bound, action, [passkey.registration]);
  assert.equal(active.ok, true);
  const revoked = verifyPasskeyDecision(bound, action, [{ ...passkey.registration, revoked: true }]);
  assert.equal(revoked.ok, false);
  assert.deepEqual(revoked.errors, ["revoked_key"]);
});

test("the production host is the only relying party besides localhost", async () => {
  assert.equal(passkeyContext({ hostname: "localhost", origin: "http://localhost:4177" })?.rpId, "localhost");
  assert.equal(passkeyContext({ hostname: "usegatepass.com", origin: "https://usegatepass.com" })?.rpId, PASSKEY_PRODUCTION_RP_ID);
  assert.equal(passkeyContext({ hostname: "www.usegatepass.com", origin: "https://www.usegatepass.com" })?.origin, "https://www.usegatepass.com");
  assert.equal(passkeyContext({ hostname: "preview.netlify.app", origin: "https://preview.netlify.app" }), null);
  assert.equal(passkeyContext({ hostname: "usegatepass.com.evil", origin: "https://usegatepass.com.evil" }), null);
  const record = await approved("submit_vendor_payment", PAYMENT, "2026-12-10T15:02:00.000Z");
  const action = actionFor(record, PAYMENT);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const bound = bindPasskeyDecision(record, passkey.assertExactAction(action, record.id));
  bound.assertion.origin = "https://usegatepass.com";
  bound.assertion.rpId = PASSKEY_PRODUCTION_RP_ID;
  const moved = verifyPasskeyDecision(bound, action, [passkey.registration], {
    origin: "https://usegatepass.com",
    rpId: PASSKEY_PRODUCTION_RP_ID,
  });
  assert.equal(moved.errors.includes("schema_invalid"), false);
  assert.ok(moved.errors.includes("authenticator_data"));
  bound.assertion.origin = "https://usegatepass.com.evil";
  const rejected = verifyPasskeyDecision(bound, action, [passkey.registration]);
  assert.ok(rejected.errors.includes("schema_invalid"));
});
