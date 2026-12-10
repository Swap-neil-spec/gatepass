import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildSamePartyDecision } from "../src/demo.js";
import {
  issueDecisionRecord,
  readApprovalRequest,
  revokeDecisionRecord,
  verifyDecisionChain,
  verifyDecisionRecord,
} from "../src/decision-record.js";
import { createGateway } from "../src/gateway.js";
import { demoPrivateKey } from "../src/keys.js";
import { readHapsFixture } from "../src/haps.js";
import { NOW, loadPolicy } from "./helpers.js";

const playbookJson = JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")) as {
  id: string;
};

function desk() {
  const gateway = createGateway({ policy: loadPolicy(), playbook: playbookJson, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  return gateway;
}

const draftArgs = { caseRef: "ACAT-1182", body: "still at the prior firm" };

test("a decision record signs, verifies, and rejects different arguments", async () => {
  const gateway = desk();
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: draftArgs,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  assert.ok(doc);
  const check = verifyDecisionRecord(doc, { args: draftArgs });
  assert.equal(check.ok, true);
  assert.equal(check.callable, true);
  assert.equal(doc.policyVersion, "2026-10-28");
  assert.equal(doc.playbookVersion, "2026-10-29");
  assert.equal(doc.revokeStatus, "active");
  assert.equal(doc.prevHash, null);
  const tampered = verifyDecisionRecord(doc, { args: { ...draftArgs, body: "a different sentence" } });
  assert.equal(tampered.ok, false);
  assert.ok(tampered.errors.includes("args_mismatch"));
  const broken = verifyDecisionRecord({ ...doc, argsHash: doc.actionHash });
  assert.equal(broken.ok, false);
  assert.ok(broken.errors.includes("payload_hash_mismatch"));
});

test("decision records chain, and a revoke link blocks a new call", async () => {
  const gateway = desk();
  await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: draftArgs,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "read_case",
    args: { caseRef: "ACAT-1182" },
    now: NOW,
    execute: () => ({ read: true }),
  });
  const docs = gateway.decisionDocs();
  assert.equal(docs.length, 2);
  assert.equal(docs[1]?.prevHash, docs[0]?.payloadHash);
  assert.equal(verifyDecisionChain(docs).ok, true);
  const revoked = revokeDecisionRecord({
    id: "dr_revoke_demo",
    prior: docs[1]!,
    at: NOW,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const chain = verifyDecisionChain([...docs, revoked]);
  assert.equal(chain.ok, true);
  assert.equal(chain.callable, false);
  const blocked = verifyDecisionRecord(revoked, { requireActive: true });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.errors.includes("revoked"));
  const wrongLink = revokeDecisionRecord({
    id: "dr_wrong_link",
    prior: docs[0]!,
    at: NOW,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const snapped = verifyDecisionChain([...docs, wrongLink]);
  assert.equal(snapped.ok, false);
  assert.ok(snapped.errors.includes("chain_broken"));
});

test("a decision record stays in its namespace, and soft forget keeps it", async () => {
  const gateway = desk();
  const other = createGateway({ policy: loadPolicy(), playbook: playbookJson, namespace: "ns_desk_b" });
  await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: draftArgs,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs()[0];
  assert.ok(doc);
  const crossed = verifyDecisionRecord(doc, { namespaceId: other.namespace().id });
  assert.equal(crossed.ok, false);
  assert.ok(crossed.errors.includes("namespace_mismatch"));
  assert.equal(other.decisionDocs().length, 0);
  const row = gateway.decisions().find((entry) => entry.decisionRecordId === doc.id);
  assert.ok(row);
  gateway.forgetDecision(row.id, NOW);
  assert.equal(gateway.decisions().some((entry) => entry.id === row.id), false);
  assert.equal(gateway.decisionDocs().some((entry) => entry.id === doc.id), true);
  assert.match(gateway.exportJson(), new RegExp(doc.id));
});

test("a decision record where the requester and the approver are the same party is rejected", () => {
  const doc = buildSamePartyDecision(loadPolicy());
  assert.equal(doc.agentId, "drafter-02");
  assert.equal(doc.approverId, doc.agentId);
  assert.equal(doc.synthetic, true);
  const check = verifyDecisionRecord(doc);
  assert.equal(check.ok, false);
  assert.equal(check.callable, false);
  assert.ok(check.record);
  assert.ok(check.errors.includes("same_party"));
  assert.equal(check.record?.payloadHash, doc.payloadHash);
  const chain = verifyDecisionChain([doc]);
  assert.equal(chain.ok, false);
  assert.ok(chain.errors.includes("same_party"));
  const distinct = verifyDecisionRecord({ ...doc, approverId: "ops_j_rivera" });
  assert.equal(distinct.ok, false);
  assert.equal(distinct.errors.includes("same_party"), false);
  assert.ok(distinct.errors.includes("payload_hash_mismatch") || distinct.errors.includes("signature_mismatch"));
});

test("model version and prompt or output hashes are signed when present", async () => {
  const gateway = desk();
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: draftArgs,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  assert.ok(doc);
  assert.ok(done.receipt);
  assert.equal(doc.modelVersion, null);
  assert.equal(doc.promptHash, null);
  assert.equal(doc.outputHash, null);
  assert.equal(verifyDecisionRecord(doc).ok, true);
  const stripped = { ...doc } as Partial<typeof doc>;
  delete stripped.modelVersion;
  const missing = verifyDecisionRecord(stripped);
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.includes("schema_invalid"));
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
    modelVersion: "vendor-model-2026.10",
    promptHash: doc.argsHash,
    outputHash: doc.actionHash,
  });
  const check = verifyDecisionRecord(richer);
  assert.equal(check.ok, true);
  assert.equal(richer.modelVersion, "vendor-model-2026.10");
  assert.equal(richer.promptHash, doc.argsHash);
  assert.equal(richer.outputHash, doc.actionHash);
  const flipped = verifyDecisionRecord({ ...richer, modelVersion: "other-model-2026.11" });
  assert.equal(flipped.ok, false);
  assert.throws(
    () =>
      issueDecisionRecord({
        id: "dr_model_bad",
        receipt: done.receipt!,
        namespaceId: doc.namespaceId,
        profileId: doc.profileId,
        playbookId: doc.playbookId,
        playbookVersion: doc.playbookVersion,
        policyId: doc.policyId,
        policyVersion: doc.policyVersion,
        prevHash: null,
        auditorPrivateKey: demoPrivateKey("auditor"),
        modelVersion: "not a model",
      }),
    /schema_invalid/,
  );
});

test("a HAPS fixture that embeds a same-party record is rejected", () => {
  const doc = buildSamePartyDecision(loadPolicy());
  const read = readHapsFixture({
    claims: {
      intent_hash: "sha256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      presentation_hash: "sha256:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
      aud: "did:web:firm_sample_desk",
      jti: doc.id,
      assurance: { method: "software.approver" },
    },
    decisionRecord: doc,
  });
  assert.equal(read.experimental, true);
  assert.equal(read.ok, false);
  assert.equal(read.verdict, "rejected");
  assert.ok(read.errors.includes("same_party"));
});

test("an approval request is read as a challenge shape and nothing else", () => {
  const request = readApprovalRequest({
    withHuman: true,
    tool: "send_status",
    agentId: "drafter-02",
    args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
  });
  assert.equal(request.withHuman, true);
  assert.equal(request.caseRef, "ACAT-1182");
  assert.throws(() => readApprovalRequest({ withHuman: false, tool: "send_status" }), /approval_request_invalid/);
});
