import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { adaptAapApproval } from "../src/adapt.js";
import { run } from "../src/cli.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const request = JSON.parse(readFileSync(new URL("../fixtures/approved-request.json", import.meta.url), "utf8")) as {
  decision: { note: string };
  arguments: Record<string, unknown>;
};
const mandate = JSON.parse(readFileSync(new URL("../fixtures/mandate.json", import.meta.url), "utf8")) as {
  requesterId: string;
  approverId: string;
};
const sameParty = JSON.parse(readFileSync(new URL("../fixtures/same-party-mandate.json", import.meta.url), "utf8")) as unknown;

test("an approved AAP request becomes a Decision Record that verifies", () => {
  const { record, check } = adaptAapApproval({ request, mandate, policy });
  assert.equal(check.ok, true);
  assert.equal(check.callable, true);
  assert.equal(record.agentId, mandate.requesterId);
  assert.equal(record.approverId, mandate.approverId);
  assert.equal(record.tool, "send_status");
  assert.equal(record.caseRef, "ACAT-1182");
  assert.equal(record.result, "would_have_sent");
  assert.equal(record.presence, "software");
  assert.equal(record.modelVersion, null);
  assert.equal(record.promptHash, null);
  assert.equal(record.outputHash, null);
  const withModel = adaptAapApproval({
    request,
    mandate: {
      ...mandate,
      modelVersion: "vendor-model-2026.10",
      promptHash: record.argsHash,
      outputHash: record.actionHash,
    },
    policy,
  });
  assert.equal(withModel.check.ok, true);
  assert.equal(withModel.record.modelVersion, "vendor-model-2026.10");
  assert.equal(withModel.record.promptHash, record.argsHash);
  assert.equal(withModel.record.outputHash, record.actionHash);
  assert.equal(record.synthetic, true);
  assert.equal(JSON.stringify(record).includes(request.decision.note), false);
  assert.equal(JSON.stringify(record).includes("gatepass-demo"), false);
  const tampered = verifyDecisionRecord({ ...record, result: "executed" });
  assert.equal(tampered.ok, false);
  assert.ok(tampered.errors.includes("payload_hash_mismatch") || tampered.errors.includes("signature_mismatch"));
  const wrongArgs = verifyDecisionRecord(record, { args: { ...request.arguments, template: "other" } });
  assert.equal(wrongArgs.ok, false);
  assert.ok(wrongArgs.errors.includes("args_mismatch"));
});

test("the same requester and approver is rejected", () => {
  const { record, check } = adaptAapApproval({ request, mandate: sameParty, policy });
  assert.equal(record.agentId, record.approverId);
  assert.equal(check.ok, false);
  assert.equal(check.callable, false);
  assert.ok(check.errors.includes("same_party"));
});

test("a decision that is not approved does not become a record", () => {
  const denied = { ...request, status: "denied", decision: { status: "denied", decided_at: "2026-10-28T18:02:04Z" } };
  assert.throws(() => adaptAapApproval({ request: denied, mandate, policy }), /aap_not_approved/);
  const extra = {
    ...request,
    decision: { ...request.decision, approver_id: "ops_j_rivera" },
  };
  assert.throws(() => adaptAapApproval({ request: extra, mandate, policy }), /aap_shape/);
});

test("the CLI writes a record gatepass verify will accept, and rejects same-party", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-aap-"));
  const out = join(dir, "decision.json");
  const requestPath = join(dir, "request.json");
  const mandatePath = join(dir, "mandate.json");
  const samePath = join(dir, "same.json");
  writeFileSync(requestPath, JSON.stringify(request));
  writeFileSync(mandatePath, JSON.stringify(mandate));
  writeFileSync(samePath, JSON.stringify(sameParty));
  const written: string[] = [];
  const recordWrite = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    written.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  let recorded = 1;
  try {
    recorded = run(["record", requestPath, "--mandate", mandatePath, "--out", out]);
  } finally {
    process.stdout.write = recordWrite;
  }
  assert.equal(recorded, 0);
  const recordedText = written.join("");
  assert.match(recordedText, /Synthetic sample key/);
  assert.equal(/\bdemo\b/i.test(recordedText), false);
  const doc = JSON.parse(readFileSync(out, "utf8")) as { kind: string };
  assert.equal(doc.kind, "gatepass.decision");
  assert.equal(verifyDecisionRecord(doc).ok, true);
  const sameOut = join(dir, "same-decision.json");
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(run(["record", requestPath, "--mandate", samePath, "--out", sameOut]), 1);
  } finally {
    process.stdout.write = write;
  }
  assert.match(lines.join(""), /Rejected/);
  assert.match(lines.join(""), /same_party/);
  assert.equal(verifyDecisionRecord(JSON.parse(readFileSync(sameOut, "utf8"))).ok, false);
});
