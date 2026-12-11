import assert from "node:assert/strict";
import test from "node:test";
import { actionHash as kitActionHash } from "@gatepass/kit";
import { verifyRecord } from "@gatepass/verifier";
import { actionHash, exactActionChallenge } from "../src/action.js";
import { randomBytes } from "../src/crypto.js";
import { issueDecision, verifyDecision } from "../src/decision.js";

const action = {
  firmId: "sample-bd",
  agentId: "agent-desk",
  permitId: "permit-wire",
  tool: "send_wire",
  args: { amount: "250.00", currency: "USD", payee: "Synthetic Vendor" },
};

const base = {
  namespaceId: "gatepass",
  profileId: "mcp-approval",
  playbookId: "mcp-exact",
  playbookVersion: "2026-12-11",
  policyId: "mcp-exact",
  policyVersion: "2026-12-11",
};

function issued(decision: "approve" | "deny" = "approve", approverId = "approver-ops") {
  return issueDecision({
    id: "rec-wire-4401",
    receiptId: "rcpt-wire-4401",
    action,
    caseRef: "WIRE-4401",
    approverId,
    approverLabel: "J. Rivera",
    decision,
    at: "2026-12-11T16:13:00.000Z",
    privateKey: randomBytes(32),
    ...base,
  });
}

test("an approval verifies as Valid here and in the kit verifier", () => {
  const record = issued();
  assert.equal(verifyDecision(record, { args: action.args }).status, "Valid");
  assert.equal(verifyRecord(record, { args: action.args }).status, "Valid");
  assert.equal(
    record.actionHash,
    kitActionHash({
      firmId: action.firmId,
      agentId: action.agentId,
      permitId: action.permitId,
      tool: action.tool,
      args: action.args,
    }),
  );
  assert.equal(record.actionHash, actionHash(action));
});

test("a changed amount is Tampered and a denial record stays Valid", () => {
  const record = issued();
  const tampered = verifyDecision(record, { args: { ...action.args, amount: "250.01" } });
  assert.equal(tampered.status, "Tampered");
  assert.equal(verifyRecord(record, { args: { ...action.args, amount: "250.01" } }).status, "Tampered");
  const denial = issued("deny");
  assert.equal(denial.result, "denied");
  assert.equal(verifyDecision(denial, { args: action.args }).status, "Valid");
});

test("revocation and the same party are distinct verdicts", () => {
  const record = issued();
  assert.equal(verifyDecision(record, { revokedPayloads: [record.payloadHash] }).status, "Revoked");
  const revoked = issueDecision({
    id: "rec-wire-4402",
    receiptId: "rcpt-wire-4402",
    action,
    caseRef: "WIRE-4401",
    approverId: "approver-ops",
    approverLabel: "J. Rivera",
    decision: "approve",
    at: "2026-12-11T16:14:00.000Z",
    privateKey: randomBytes(32),
    revokeStatus: "revoked",
    prevHash: record.payloadHash,
    ...base,
  });
  assert.equal(verifyDecision(revoked).status, "Revoked");
  assert.equal(verifyRecord(revoked).status, "Revoked");
  const same = issued("approve", "agent-desk");
  assert.equal(verifyDecision(same).status, "Rejected");
  assert.equal(verifyRecord(same).status, "Rejected");
});

test("a flipped signature byte is Tampered", () => {
  const record = issued();
  const broken = { ...record, signature: record.signature.slice(0, -1) + (record.signature.endsWith("a") ? "b" : "a") };
  assert.equal(verifyDecision(broken).status, "Tampered");
});

test("the action challenge digest requires a nonce and is not a bare action hash", () => {
  const nonce = randomBytes(16);
  const challenge = exactActionChallenge(action, nonce);
  assert.equal(challenge.length, 32);
  const bare = actionHash(action).slice("sha256:".length);
  let hex = "";
  for (const byte of challenge) hex += byte.toString(16).padStart(2, "0");
  assert.notEqual(hex, bare);
  assert.deepEqual(exactActionChallenge(action, nonce), challenge);
  const other = randomBytes(16);
  assert.notDeepEqual(exactActionChallenge(action, other), challenge);
  assert.throws(() => exactActionChallenge(action, randomBytes(8)), /nonce/);
  assert.throws(() => exactActionChallenge(action, new Uint8Array()), /nonce/);
});
