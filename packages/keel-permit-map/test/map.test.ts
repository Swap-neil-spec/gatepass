import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  buildSamePartyDecision,
  createGateway,
  demoPrivateKey,
  revokeDecisionRecord,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { run } from "../src/cli.js";
import { closureForPermit, decisionToPermit, matchPermit, readPermitShape } from "../src/map.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;
const NOW = "2026-10-28T18:02:14.000Z";
const draft = JSON.parse(readFileSync(new URL("../fixtures/draft-appendix-a1.json", import.meta.url), "utf8")) as unknown;

function desk() {
  const gateway = createGateway({ policy, playbook, namespace: "ns_demo_bd" });
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  return gateway;
}

async function recorded(): Promise<DecisionRecordDoc> {
  const gateway = desk();
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  if (!doc) throw new Error("missing record");
  return doc;
}

test("a verified record maps to permit-shaped JSON and matches on the way back", async () => {
  const doc = await recorded();
  const permit = decisionToPermit(doc);
  assert.equal(permit.decision, "allow");
  assert.equal(permit.subject_type, "gatepass.agent");
  assert.equal(permit.subject_id, doc.agentId);
  assert.equal(permit.action_name, doc.tool);
  assert.equal(permit.policy_id, doc.policyId);
  assert.equal(permit.policy_version, doc.policyVersion);
  assert.equal(permit.binding_request_hash, doc.argsHash.slice("sha256:".length));
  assert.equal(permit.decision_details.profile, "draft-munoz-scitt-permit-profile-01");
  assert.equal(permit.decision_details.gatepass_authority_lineage.authority_representation.use, "once");
  assert.equal(permit.decision_details.gatepass_authority_lineage.parent_permit_id, null);
  assert.equal(permit.decision_details.cose, false);
  assert.equal(permit.decision_details.scitt, false);
  const closure = closureForPermit(permit);
  assert.equal(closure.dispatch_request_digest_v1, permit.binding_request_hash);
  assert.equal(closure.provider_response_digest_v1, null);
  const match = matchPermit(doc, permit, closure);
  assert.equal(match.bound, true);
  assert.deepEqual(match.errors, []);
  assert.equal(match.experimental, true);
  assert.equal(match.cose, false);
  const flipped = { ...closure, dispatch_request_digest_v1: `${"0".repeat(64)}` };
  const broken = matchPermit(doc, permit, flipped);
  assert.equal(broken.bound, false);
  assert.ok(broken.errors.includes("closure_mismatch"));
});

test("a same-party record is not emitted as allow", () => {
  const doc = buildSamePartyDecision(policy);
  assert.throws(() => decisionToPermit(doc), /decision_not_verifiable/);
  const match = matchPermit(doc, { decision: "allow", subject_type: "gatepass.agent", subject_id: doc.agentId, policy_id: doc.policyId, policy_version: doc.policyVersion, binding_request_hash: doc.argsHash.slice(7) });
  assert.equal(match.bound, false);
  assert.ok(match.errors.includes("same_party"));
});

test("revoked maps to deny and escalated maps to challenge", async () => {
  const doc = await recorded();
  const revoked = revokeDecisionRecord({
    id: "dr_revoke_demo",
    prior: doc,
    at: NOW,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const denied = decisionToPermit(revoked);
  assert.equal(denied.decision, "deny");
  assert.equal(denied.reason, "gatepass-revoked");
  assert.throws(() => closureForPermit(denied), /closure_not_applicable/);
  assert.equal(matchPermit(revoked, denied).bound, true);

  const gateway = desk();
  const hit = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args: { caseRef: "ACAT-1182", template: "you should move this" },
    now: NOW,
    execute: () => ({ sent: true }),
  });
  const escalated = gateway.decisionDocs().find((row) => row.receiptId === hit.receipt?.id);
  assert.ok(escalated);
  assert.equal(escalated.result, "escalated");
  const challenge = decisionToPermit(escalated);
  assert.equal(challenge.decision, "challenge");
  assert.equal(matchPermit(escalated, challenge).bound, true);
});

test("the draft appendix shape reads, and it does not bind a GatePass record", async () => {
  const doc = await recorded();
  const read = readPermitShape(draft);
  assert.equal(read.ok, true);
  assert.equal(read.permit?.decision, "allow");
  assert.equal(read.permit?.subjectType, "spiffe");
  assert.equal(read.permit?.policyId, "default-allow-policy");
  assert.equal(read.permit?.bindingRequestHash, "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2");
  const match = matchPermit(doc, draft);
  assert.equal(match.bound, false);
  assert.ok(match.errors.includes("binding_mismatch"));
  assert.ok(match.errors.includes("subject_mismatch"));
  assert.ok(match.errors.includes("policy_mismatch"));
});

test("the CLI writes a permit and a closure for a verified record", async () => {
  const doc = await recorded();
  const dir = mkdtempSync(join(tmpdir(), "gatepass-keel-"));
  const recordPath = join(dir, "decision.json");
  const out = join(dir, "permit.json");
  const closurePath = join(dir, "closure.json");
  writeFileSync(recordPath, JSON.stringify(doc));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  let code = 1;
  try {
    code = run(["map", recordPath, "--out", out, "--closure", closurePath]);
  } finally {
    process.stdout.write = write;
  }
  assert.equal(code, 0);
  assert.match(lines.join(""), /Experimental map to draft-munoz-scitt-permit-profile-01/);
  assert.match(lines.join(""), /Not an RFC/);
  const permit = JSON.parse(readFileSync(out, "utf8")) as { decision: string };
  const closure = JSON.parse(readFileSync(closurePath, "utf8")) as { dispatch_request_digest_v1: string };
  assert.equal(permit.decision, "allow");
  assert.equal(matchPermit(doc, permit, closure).bound, true);
});
