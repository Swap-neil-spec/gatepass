import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildSamePartyDecision,
  canonical,
  createGateway,
  demoPrivateKey,
  digest,
  issueDecisionRecord,
  revokeDecisionRecord,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { decisionToAction, readActionRecord } from "../src/action.js";
import { run } from "../src/cli.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;
const NOW = "2026-10-28T18:02:14.000Z";
const VECTOR_PIN = "pOaccW6Csyo1POtxjixPH80oux9--YC1tzzaENT4vQ0";
const allowed = JSON.parse(readFileSync(new URL("../fixtures/public/001-allowed.json", import.meta.url), "utf8")) as unknown;
const blocked = JSON.parse(readFileSync(new URL("../fixtures/public/002-blocked.json", import.meta.url), "utf8")) as { outcome: string };
const tampered = JSON.parse(readFileSync(new URL("../fixtures/public/002-tampered-outcome.json", import.meta.url), "utf8")) as unknown;

function desk() {
  const gateway = createGateway({ policy, playbook, namespace: "ns_demo_bd" });
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  return gateway;
}

async function recorded(): Promise<{ doc: DecisionRecordDoc; args: Record<string, unknown>; receiptId: string }> {
  const gateway = desk();
  const args = { caseRef: "ACAT-1182", body: "still at the prior firm" };
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  if (!doc || !done.receipt) throw new Error("missing record");
  return { doc, args, receiptId: done.receipt.id };
}

test("an approved record becomes an ACTION-v1 shape that verifies under the sample key", async () => {
  const { doc, args } = await recorded();
  const action = decisionToAction(doc, { args });
  assert.equal(action.v, "action-1");
  assert.equal(action.outcome, "ALLOWED");
  assert.equal(action.tool, doc.tool);
  assert.equal(action.args_hash, doc.argsHash.slice("sha256:".length));
  assert.equal(action.args_hash, digest(canonical(args)).slice("sha256:".length));
  assert.equal(action.session_id, "");
  assert.equal(action.intent_hash, "");
  assert.equal(action.org_id, doc.firmId);
  assert.equal(action.agent, doc.agentId);
  assert.deepEqual(action.policy_applied, [...action.policy_applied].sort());
  assert.ok(action.policy_applied.includes(`policy:${doc.policyId}@${doc.policyVersion}`));
  const read = readActionRecord(action, { profile: "action-1", pin: action.public_key });
  assert.equal(read.ok, true);
  assert.equal(read.trust, "pinned");
  const flipped = readActionRecord({ ...action, outcome: "BLOCKED" }, { profile: "action-1", pin: action.public_key });
  assert.equal(flipped.ok, false);
  assert.ok(flipped.errors.includes("signature_mismatch"));
  assert.throws(() => decisionToAction(doc, { args: { ...args, body: "other" } }), /args_hash_mismatch/);
});

test("intent_hash is copied only when a session id is set", async () => {
  const gateway = desk();
  const args = { caseRef: "ACAT-1182", body: "still at the prior firm" };
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  assert.ok(doc);
  assert.ok(done.receipt);
  const richer = issueDecisionRecord({
    id: "dr_model_fields",
    receipt: done.receipt,
    namespaceId: doc.namespaceId,
    profileId: doc.profileId,
    playbookId: doc.playbookId,
    playbookVersion: doc.playbookVersion,
    policyId: doc.policyId,
    policyVersion: doc.policyVersion,
    prevHash: null,
    auditorPrivateKey: demoPrivateKey("auditor"),
    promptHash: doc.argsHash,
  });
  const withSession = decisionToAction(richer, { sessionId: "sess-demo" });
  assert.equal(withSession.session_id, "sess-demo");
  assert.equal(withSession.intent_hash, doc.argsHash.slice("sha256:".length));
  const withoutSession = decisionToAction(richer);
  assert.equal(withoutSession.session_id, "");
  assert.equal(withoutSession.intent_hash, "");
});

test("blocked, revoked, and same-party decisions stay off ALLOWED", async () => {
  const gateway = desk();
  const denied = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
    now: NOW,
    unattended: true,
    execute: () => ({ sent: true }),
  });
  const blocked = gateway.decisionDocs().find((row) => row.receiptId === denied.receipt?.id);
  assert.ok(blocked);
  assert.equal(blocked.result, "denied");
  assert.equal(decisionToAction(blocked).outcome, "BLOCKED");

  const { doc } = await recorded();
  const revoked = revokeDecisionRecord({
    id: "dr_revoke_demo",
    prior: doc,
    at: NOW,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  assert.equal(decisionToAction(revoked).outcome, "BLOCKED");
  assert.throws(() => decisionToAction(buildSamePartyDecision(policy)), /decision_not_verifiable/);
});

test("published ACTION-v1 vectors verify only under the published vector key", () => {
  const allow = readActionRecord(allowed, { profile: "action-1", pin: VECTOR_PIN });
  assert.equal(allow.ok, true);
  assert.equal(allow.record?.outcome, "ALLOWED");
  const block = readActionRecord(blocked, { profile: "action-1", pin: VECTOR_PIN });
  assert.equal(block.ok, true);
  assert.equal(block.record?.outcome, "BLOCKED");
  const wrongPin = readActionRecord(allowed, { profile: "action-1", pin: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" });
  assert.equal(wrongPin.ok, false);
  assert.ok(wrongPin.errors.includes("pin_mismatch"));
  const changed = readActionRecord(tampered, { profile: "action-1", pin: VECTOR_PIN });
  assert.equal(changed.ok, false);
  assert.ok(changed.errors.includes("signature_mismatch"));
});

test("the CLI writes a sample-key record and says it is not Aqta", async () => {
  const { doc } = await recorded();
  const dir = mkdtempSync(join(tmpdir(), "gatepass-aqta-"));
  const recordPath = join(dir, "decision.json");
  const out = join(dir, "action.json");
  writeFileSync(recordPath, JSON.stringify(doc));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  let code = 1;
  try {
    code = run(["map", recordPath, "--out", out]);
  } finally {
    process.stdout.write = write;
  }
  assert.equal(code, 0);
  assert.match(lines.join(""), /Sample key/);
  assert.match(lines.join(""), /Not Aqta/);
  const action = JSON.parse(readFileSync(out, "utf8")) as { public_key: string; outcome: string };
  assert.equal(action.outcome, "ALLOWED");
  assert.equal(readActionRecord(action, { profile: "action-1", pin: action.public_key }).ok, true);
});
