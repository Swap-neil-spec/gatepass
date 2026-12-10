import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSampleChain } from "../src/demo.js";
import { issueDecisionRecord, verifyDecisionRecord } from "../src/decision-record.js";
import { demoPrivateKey } from "../src/keys.js";
import { verifyPayload } from "../src/receipt.js";
import { loadPolicy } from "./helpers.js";

test("a signed receipt past its permit expiry is not verified", () => {
  const sample = buildSampleChain(loadPolicy());
  const fresh = verifyPayload(sample, { now: "2026-10-28T18:03:00.000Z" });
  assert.equal(fresh.tone, "verified");
  const expired = verifyPayload(sample, { now: "2026-11-09T00:00:00.000Z" });
  assert.equal(expired.tone, "rejected");
  assert.equal(expired.errors.includes("expired"), true);
  assert.notEqual(expired.title, "Verified");
});

test("the sample key is refused as a production signer", () => {
  const sample = buildSampleChain(loadPolicy());
  const receipt = sample.chain[1];
  assert.ok(receipt);
  const record = issueDecisionRecord({
    id: "dr_sample_guard",
    receipt,
    namespaceId: "ns_sample",
    profileId: "gp_ns_sample",
    playbookId: "pb_sample",
    playbookVersion: "2026-10-28",
    policyId: "gp_proxy_v1",
    policyVersion: "2026-10-28",
    prevHash: null,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const sampleMode = verifyDecisionRecord(record, { mode: "sample", now: "2026-10-28T18:03:00.000Z" });
  assert.equal(sampleMode.ok, true);
  assert.equal(sampleMode.record?.synthetic, true);
  const production = verifyDecisionRecord(record, { mode: "production", now: "2026-10-28T18:03:00.000Z" });
  assert.equal(production.ok, false);
  assert.equal(production.errors.includes("sample_key"), true);
  const tampered = verifyDecisionRecord({ ...record, result: "recorded" });
  assert.equal(tampered.ok, false);
  const revoked = { ...record, revokeStatus: "revoked", result: "revoked" };
  assert.equal(verifyDecisionRecord(revoked).ok, false);
});
