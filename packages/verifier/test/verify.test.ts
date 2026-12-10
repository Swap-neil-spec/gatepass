import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildSamePartyDecision,
  createGateway,
  demoPrivateKey,
  revokeDecisionRecord,
  verifyDecisionRecord,
} from "@gatepass/kit";
import { run } from "../src/cli.js";
import { verifyRecord } from "../src/verify.js";

const policy = JSON.parse(readFileSync(new URL("../../kit/policy/tier.json", import.meta.url), "utf8")) as unknown;
const playbook = JSON.parse(readFileSync(new URL("../../kit/policy/playbook-tier.json", import.meta.url), "utf8")) as { id: string };
const now = "2026-10-28T18:02:14.000Z";
const args = { caseRef: "ACAT-1182", template: "pending_at_clearing" };

async function issued() {
  const gateway = createGateway({ policy, playbook, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", playbook.id);
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args,
    now,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ shadow: true }),
  });
  const record = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  if (!record) throw new Error("missing record");
  return record;
}

test("a kit record is Valid here and in the kit", async () => {
  const record = await issued();
  const result = verifyRecord(record, { args });
  assert.equal(result.status, "Valid");
  assert.equal(result.signatureOk, true);
  assert.equal(verifyDecisionRecord(record, { args }).ok, true);
  const wrong = verifyRecord(record, { args: { ...args, template: "other" } });
  assert.equal(wrong.status, "Tampered");
  assert.ok(wrong.errors.includes("args_mismatch"));
  const flipped = verifyRecord({ ...record, result: "executed" });
  assert.equal(flipped.status, "Tampered");
  assert.equal(flipped.signatureOk, false);
});

test("the same party is Rejected and a revoke is Revoked", async () => {
  const same = buildSamePartyDecision(policy);
  const rejected = verifyRecord(same);
  assert.equal(rejected.status, "Rejected");
  assert.equal(rejected.signatureOk, true);
  assert.ok(rejected.errors.includes("same_party"));
  assert.equal(verifyDecisionRecord(same).ok, false);
  const record = await issued();
  const revoked = revokeDecisionRecord({
    id: "dr_verifier_revoke",
    prior: record,
    at: now,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const result = verifyRecord(revoked);
  assert.equal(result.status, "Revoked");
  assert.equal(result.signatureOk, true);
});

test("the command prints Valid for a sample file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-verifier-"));
  const file = join(dir, "decision.json");
  writeFileSync(file, JSON.stringify(await issued()));
  assert.equal(run([file]), 0);
  const broken = JSON.parse(readFileSync(file, "utf8")) as { result: string };
  broken.result = "executed";
  const tampered = join(dir, "tampered.json");
  writeFileSync(tampered, JSON.stringify(broken));
  assert.equal(run([tampered]), 1);
});
