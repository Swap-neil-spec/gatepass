import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createGateway } from "../src/gateway.js";
import { hapsDigest, readHapsFixture, writeHapsFixture } from "../src/haps.js";
import { canonical } from "../src/canonical.js";
import { NOW, loadPolicy } from "./helpers.js";

const playbook = JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")) as { id: string };
const args = { caseRef: "ACAT-1182", template: "pending_at_clearing" };

async function record() {
  const gateway = createGateway({ policy: loadPolicy(), playbook, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", playbook.id);
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args,
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ shadow: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  if (!doc) throw new Error("missing record");
  return doc;
}

test("a decision record writes a HAPS 0.4 fixture and reads it back", async () => {
  const doc = await record();
  const fixture = writeHapsFixture(doc, args);
  assert.equal(fixture.haps, "0.4");
  assert.equal(fixture.experimental, true);
  assert.equal(fixture.claims.intent_hash, hapsDigest(canonical(args)));
  assert.equal(fixture.claims.assurance.method, "webauthn.local");
  assert.equal(fixture.claims.assurance.level, "HAPS-PoHP-1");
  const read = readHapsFixture(fixture, { args });
  assert.equal(read.ok, true);
  assert.equal(read.verdict, "valid");
  assert.equal(read.gatepass, true);
  const changed = readHapsFixture(fixture, { args: { ...args, template: "other" } });
  assert.equal(changed.ok, false);
  assert.equal(changed.verdict, "tampered");
  assert.ok(changed.errors.includes("args_mismatch"));
});

test("a HAPS claims file without a GatePass record is not called valid", () => {
  const sample = {
    issuer: "did:web:pp.example",
    intent_hash: "sha256:7by_BiLDfGUZTnk1RPW-mIZOEmrFEqE_WAHEx1osTbY",
    presentation_hash: "sha256:FwaQX9eSGXIC4wYumKLv8YddgrSM2zrg8djZUcDpxH0",
    aud: "did:web:bank.example",
    jti: "urn:uuid:2b9d4c11-7f3a-4c6e-9a10-5d8e2f7b1c04",
    iat: 1767916800,
    exp: 1767916920,
    assurance: { level: "HAPS-PoHP-2", verifiedAt: "2026-01-09T00:00:30Z", method: "webauthn.uv" },
    providerCertification: { ref: "https://certs.certifier.example/pcc/provider-a/2026-01" },
  };
  const read = readHapsFixture(sample);
  assert.equal(read.ok, true);
  assert.equal(read.verdict, "haps_only");
  assert.equal(read.gatepass, false);
});

test("a local WebAuthn ceremony is labeled as local, not as a vendor passkey", async () => {
  const gateway = createGateway({ policy: loadPolicy(), playbook, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", playbook.id);
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args,
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ shadow: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  assert.ok(doc);
  assert.equal(doc.presence, "webauthn_local");
  assert.equal(writeHapsFixture(doc, args).claims.assurance.method, "webauthn.local");
});

test("a high-risk approval without the presence stub does not run", async () => {
  const gateway = createGateway({ policy: loadPolicy(), playbook, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", playbook.id);
  let ran = false;
  const denied = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args,
    now: NOW,
    decision: "approve",
    execute: () => {
      ran = true;
    },
  });
  assert.equal(denied.status, "denied");
  assert.equal(denied.reason, "presence_required");
  assert.equal(ran, false);
});

test("the checkbox stub is not presence unless that desk allows it", async () => {
  const gateway = createGateway({ policy: loadPolicy(), playbook, namespace: "ns_sample_desk" });
  gateway.assignPlaybook("drafter-02", playbook.id);
  const denied = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args,
    now: NOW,
    decision: "approve",
    presence: "passkey_stub",
    execute: () => ({ shadow: true }),
  });
  assert.equal(denied.status, "denied");
  assert.equal(denied.reason, "presence_required");
  const allowed = createGateway({ policy: loadPolicy(), playbook, namespace: "ns_sample_desk", allowPresenceStub: true });
  allowed.assignPlaybook("drafter-02", playbook.id);
  const done = await allowed.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args,
    now: NOW,
    decision: "approve",
    presence: "passkey_stub",
    execute: () => ({ shadow: true }),
  });
  assert.equal(done.status, "done");
  const doc = allowed.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  assert.equal(doc?.presence, "passkey_stub");
  assert.equal(writeHapsFixture(doc!, args).claims.assurance.method, "passkey.stub");
});
