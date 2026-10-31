import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { issueApproval } from "../src/approve.js";
import { buildSampleChain } from "../src/demo.js";
import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
} from "../src/keys.js";
import { parsePolicy } from "../src/policy.js";
import { issueReceipt, issueRevocationReceipt, tamperReceipt, verifyPayload } from "../src/receipt.js";
import { issueRevocation } from "../src/revoke.js";
import { NOW, call, drafterPermit, loadPolicy, shift } from "./helpers.js";

test("the sample chain verifies, and a tampered copy does not", () => {
  const sample = buildSampleChain(loadPolicy());
  const view = verifyPayload(sample);
  assert.equal(view.tone, "verified");
  assert.equal(view.chain, "anchored");
  assert.equal(view.receipts.length, 2);
  assert.equal(view.receipts[1]?.id, "gp_rc_7Q2X");
  assert.equal(view.receipts[1]?.result, "would_have_sent");
  assert.equal(view.receipts[1]?.caseRef, "ACAT-1182");
  assert.equal(view.receipts[0]?.agentRole, "scout");
  assert.equal(view.receipts[1]?.agentId, "drafter-02");
  assert.equal(JSON.stringify(view).includes("clientName"), false);

  const tampered = verifyPayload({
    chain: [sample.chain[0], tamperReceipt(sample.chain[1]!)],
  });
  assert.equal(tampered.tone, "rejected");
  assert.deepEqual(tampered.receipts, []);
  assert.equal(tampered.errors.includes("payload_hash_mismatch") || tampered.errors.includes("signature_mismatch"), true);

  const alone = verifyPayload(sample.chain[1]);
  assert.equal(alone.tone, "verified");
  assert.equal(alone.chain, "partial");
});

test("extra fields are withheld, including anything that looks like a client record", () => {
  const sample = buildSampleChain(loadPolicy());
  const dirty = { ...sample.chain[1], clientName: "hidden", body: "You should buy this fund." };
  const view = verifyPayload(dirty);
  assert.equal(view.tone, "rejected");
  assert.equal(view.errors[0], "schema_invalid");
  assert.equal(JSON.stringify(view).includes("hidden"), false);
  assert.equal(JSON.stringify(view).includes("You should"), false);
  assert.equal(verifyPayload("x".repeat(12001)).errors[0], "payload_too_large");
  assert.equal(verifyPayload("{").errors[0], "not_json");
});

test("an advice body is hashed, not copied onto the receipt", () => {
  const parsed = parsePolicy(loadPolicy());
  const permit = drafterPermit(parsed);
  const body = "You should buy this fund. It is suitable for your risk tolerance.";
  const action = call("send_client_message", { caseRef: "OPEN-442", body });
  const approval = issueApproval({
    id: "ap_advice_block",
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: shift(NOW, -10_000),
    approvalWindowSeconds: 300,
    privateKey: demoPrivateKey("approver"),
  });
  const receipt = issueReceipt({
    id: "gp_rc_advice",
    policy: parsed,
    action,
    permit,
    approval,
    approverKeys: demoApproverKeys(),
    now: NOW,
    result: "escalated",
    prevHash: null,
    synthetic: true,
    caseRef: "OPEN-442",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const encoded = JSON.stringify(receipt);
  assert.equal(encoded.includes(body), false);
  assert.equal(encoded.includes("suitable"), false);
  assert.equal(receipt.result, "escalated");
  assert.equal(verifyPayload(receipt).tone, "verified");
});

test("the demo auditor key cannot sign a receipt that claims to be live", () => {
  const parsed = parsePolicy(loadPolicy());
  const permit = drafterPermit(parsed);
  const action = call("read_case", { caseRef: "ACAT-1182" });
  assert.throws(
    () =>
      issueReceipt({
        id: "gp_rc_live_claim",
        policy: parsed,
        action,
        permit,
        now: NOW,
        result: "recorded",
        prevHash: null,
        synthetic: false,
        caseRef: "ACAT-1182",
        auditorPrivateKey: demoPrivateKey("auditor"),
      }),
    /demo_key_requires_synthetic_flag/,
  );
});

test("revocation is itself receipted", () => {
  const parsed = parsePolicy(loadPolicy());
  const permit = drafterPermit(parsed);
  const revocation = issueRevocation({
    id: "rv_agent_demo",
    targetType: "agent",
    targetId: "drafter-02",
    firmId: permit.firmId,
    reason: "drill",
    revokedAt: shift(NOW, -5_000),
    privateKey: demoPrivateKey("firm"),
  });
  const receipt = issueRevocationReceipt({
    id: "gp_rc_revoke",
    revocation,
    permit,
    action: call("read_case", { caseRef: "REVOKE-DEMO" }),
    prevHash: null,
    synthetic: true,
    caseRef: "REVOKE-DEMO",
    now: NOW,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  assert.equal(receipt.result, "revoked");
  assert.equal(receipt.basis, "revocation");
  assert.equal(verifyPayload(receipt).tone, "verified");
  assert.equal(JSON.stringify(receipt).includes("cust_synthetic"), false);
});

test("signer copy names a synthetic sample key", () => {
  const sample = buildSampleChain(loadPolicy());
  const pinned = verifyPayload(sample);
  assert.equal(pinned.tone, "verified");
  assert.equal(
    pinned.detail,
    "Signature matches. The signer is the pinned synthetic sample key. This is not a live firm.",
  );
  const parsed = parsePolicy(loadPolicy());
  const permit = drafterPermit(parsed);
  const other = issueReceipt({
    id: "gp_rc_otherkey",
    policy: parsed,
    action: call("read_case", { caseRef: "ACAT-1182" }),
    permit,
    now: NOW,
    result: "recorded",
    prevHash: null,
    synthetic: true,
    caseRef: "ACAT-1182",
    auditorPrivateKey: new Uint8Array(32).fill(7),
  });
  const unknown = verifyPayload(other);
  assert.equal(unknown.tone, "unknown_issuer");
  assert.equal(unknown.detail, "The signer is not the pinned synthetic sample key. Treat the issuer as unknown.");
  assert.equal(/\bdemo\b/i.test(`${pinned.detail}\n${unknown.detail}`), false);
  assert.equal(`${pinned.detail}\n${unknown.detail}`.includes("\u2014"), false);
});

test("the committed sample fixture matches the signer", () => {
  const raw = readFileSync(new URL("../fixtures/sample-chain.json", import.meta.url), "utf8");
  const committed = JSON.parse(raw) as unknown;
  assert.deepEqual(committed, buildSampleChain(loadPolicy()));
  assert.equal(verifyPayload(committed).tone, "verified");
});
