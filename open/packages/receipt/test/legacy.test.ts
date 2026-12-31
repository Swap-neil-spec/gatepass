import assert from "node:assert/strict";
import test from "node:test";
import { actionHash, argsHash } from "../src/action.js";
import { CANON_LEGACY } from "../src/canon.js";
import { digest, publicKeyHex, randomBytes, signText } from "../src/crypto.js";
import { issueDecision, verifyDecision, type DecisionRecord } from "../src/decision.js";
import { jcs } from "../src/jcs.js";
import { legacyCanonical } from "../src/legacy.js";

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

test("legacy and JCS agree on a plain wire argument object", () => {
  assert.equal(legacyCanonical(action.args), jcs(action.args));
});

test("depth 9 is accepted by JCS and refused by the legacy form", () => {
  let value: unknown = { leaf: true };
  for (let i = 0; i < 9; i += 1) value = { n: value };
  assert.throws(() => legacyCanonical(value), /too_deep/);
  assert.equal(typeof jcs(value), "string");
});

test("a lone surrogate is accepted by the legacy form and refused by JCS", () => {
  assert.equal(typeof legacyCanonical("\uD800"), "string");
  assert.throws(() => jcs("\uD800"), /lone_surrogate/);
});

test("a record whose bytes differ verifies only on the explicit legacy path", () => {
  const privateKey = randomBytes(32);
  const hashed = actionHash(action, CANON_LEGACY);
  const args = argsHash(action.args, CANON_LEGACY);
  const statement = legacyCanonical({
    v: 1,
    actionHash: hashed,
    approverId: "approver-ops",
    decision: "approve",
    decidedAt: "2026-12-11T16:13:00.000Z",
  });
  const body = {
    v: 1 as const,
    kind: "gatepass.decision" as const,
    id: "rec-legacy-1",
    namespaceId: base.namespaceId,
    profileId: base.profileId,
    playbookId: base.playbookId,
    playbookVersion: base.playbookVersion,
    policyId: base.policyId,
    policyVersion: base.policyVersion,
    firmId: action.firmId,
    agentId: action.agentId,
    permitId: action.permitId,
    tool: action.tool,
    caseRef: "WIRE-4401",
    argsHash: args,
    actionHash: hashed,
    approverId: "approver-ops",
    approverLabel: "J. Rivera",
    presence: "ed25519_local" as const,
    revokeStatus: "active" as const,
    result: "recorded" as const,
    receiptId: "rcpt-legacy-1",
    receiptHash: digest(statement),
    prevHash: null,
    at: "2026-12-11T16:13:00.000Z",
    synthetic: false as const,
    modelVersion: null,
    promptHash: null,
    outputHash: null,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(privateKey),
  };
  const payload = legacyCanonical(body);
  const record: DecisionRecord = { ...body, payloadHash: digest(payload), signature: signText(payload, privateKey) };
  const jcsCheck = verifyDecision(record, { args: action.args });
  const legacyCheck = verifyDecision(record, { args: action.args, canon: CANON_LEGACY });
  if (jcs(body) === payload) {
    assert.equal(jcsCheck.status, "Valid");
    assert.equal(legacyCheck.status, "Valid");
  } else {
    assert.equal(jcsCheck.status, "Tampered");
    assert.equal(legacyCheck.status, "Valid");
  }
});

test("a new record is issued with JCS and does not need the legacy path", () => {
  const record = issueDecision({
    id: "rec-jcs-1",
    receiptId: "rcpt-jcs-1",
    action,
    caseRef: "WIRE-4401",
    approverId: "approver-ops",
    approverLabel: "J. Rivera",
    decision: "approve",
    at: "2026-12-11T16:13:00.000Z",
    privateKey: randomBytes(32),
    ...base,
  });
  assert.equal(verifyDecision(record, { args: action.args }).status, "Valid");
});
