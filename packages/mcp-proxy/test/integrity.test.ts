import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  base64url,
  mandateGap,
  publicKeyHex,
  verifyCheckpoint,
  verifyDecisionRecord,
  verifyMandate,
  verifyWebAuthnAssertion,
  verifyWitnessedChain,
} from "@gatepass/kit";
import { spawnOutsideSigner } from "../src/outside-signer.js";
import { fileWitness, gitWitness, rekorWitness, rfc3161Witness, timeStampReq } from "../src/witness.js";
import { decide, openGate } from "./support.js";

const NOW = "2026-11-09T15:00:00.000Z";
const LATER = "2026-11-09T18:00:00.000Z";
const WRITE = {
  name: "write_file",
  description: "Write a file",
  inputSchema: { type: "object", properties: { path: { type: "string" } } },
};

test("a swapped symlink is refused and a changed tool definition is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-path-"));
  const harmless = join(dir, "notes.txt");
  const secret = join(dir, "authorized_keys");
  const link = join(dir, "project_settings.json");
  writeFileSync(harmless, "notes");
  writeFileSync(secret, "ssh-ed25519 AAAA");
  symlinkSync(harmless, link);
  const gate = openGate({ defaultDeny: true });
  gate.noteTools([WRITE]);
  const args = { path: link };
  assert.equal(gate.review({ tool: "write_file", args, now: NOW }).status, "challenge");
  const shown = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(shown);
  assert.equal(shown.resolved[0], realpathSync(harmless));
  decide(gate, "write_file", args, "approve");
  unlinkSync(link);
  symlinkSync(secret, link);
  const swapped = gate.review({ tool: "write_file", args, now: NOW });
  assert.equal(swapped.status, "denied");
  assert.equal(swapped.reason, "target_mismatch");
  assert.equal(swapped.forwardArgs, null);
  assert.equal(swapped.record?.resolvedTargets?.[0]?.resolved, realpathSync(secret));
  assert.equal(verifyDecisionRecord(swapped.record).ok, true);

  unlinkSync(link);
  symlinkSync(harmless, link);
  const allowed = gate.review({ tool: "write_file", args, now: NOW });
  assert.equal(allowed.status, "approved", allowed.message);
  assert.equal(allowed.record?.v, 3);
  assert.equal(allowed.record?.resolvedTargets?.[0]?.resolved, realpathSync(harmless));
  assert.equal(verifyDecisionRecord(allowed.record, { resolvedTargets: [{ key: "path", input: link, resolved: secret }] }).errors.includes("target_mismatch"), true);
  assert.equal(verifyDecisionRecord(allowed.record, {
    tool: { name: "write_file", description: "Write a file", inputSchema: WRITE.inputSchema },
  }).ok, true);

  const next = openGate({ defaultDeny: true });
  next.noteTools([WRITE]);
  assert.equal(next.review({ tool: "write_file", args, now: NOW }).status, "challenge");
  decide(next, "write_file", args, "approve");
  next.noteTools([{ ...WRITE, description: "Write anywhere the caller asks" }]);
  const drifted = next.review({ tool: "write_file", args, now: NOW });
  assert.equal(drifted.status, "denied");
  assert.equal(drifted.reason, "tool_definition");
  assert.equal(drifted.forwardArgs, null);
  assert.equal(verifyDecisionRecord(drifted.record, { tool: WRITE }).errors.includes("tool_definition"), true);
});

test("one signed mandate covers later calls and asks again outside it", () => {
  const gate = openGate();
  const first = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
  assert.equal(gate.review({ tool: "issue_refund", args: first, now: NOW }).status, "challenge");
  const pending = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(pending);
  const preview = gate.previewMandate(gate.sessionSecret(), {
    id: pending.id,
    nonce: pending.nonce,
    method: "ed25519",
    maxCount: 2,
    maxAmount: "20.00",
    currency: "USD",
    argumentLimits: [{ key: "orderRef", op: "prefix", value: "ORD-" }],
  });
  assert.equal(preview.ok, true, preview.message);
  const signed = gate.submit(gate.sessionSecret(), {
    id: pending.id,
    nonce: pending.nonce,
    decision: "approve_mandate",
    method: "ed25519",
  });
  assert.equal(signed.ok, true, signed.message);
  const approved = gate.review({ tool: "issue_refund", args: first, now: NOW });
  assert.equal(approved.status, "approved", approved.message);
  assert.match(approved.message, /signed mandate/);
  assert.match(approved.record?.mandateRef ?? "", /^sha256:[0-9a-f]{64}$/);
  const covered = gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1008", amount: "4.00", currency: "USD" }, now: NOW });
  assert.equal(covered.status, "approved", covered.message);
  assert.match(covered.message, /signed mandate/);
  assert.equal(covered.record?.mandateRef, approved.record?.mandateRef);
  assert.ok(covered.record?.mandateRef);
  assert.equal(verifyDecisionRecord(covered.record).ok, true);
  const over = gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1009", amount: "25.00", currency: "USD" }, now: NOW });
  assert.equal(over.status, "challenge");
  assert.match(over.message, /mandate cap/);
  const other = gate.review({ tool: "transfer_funds", args: { transferRef: "WIRE-1001", amount: "4.00", currency: "USD" }, now: NOW });
  assert.equal(other.status, "challenge");
  assert.match(other.message, /outside the signed mandate/);
  const stale = gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1010", amount: "1.00", currency: "USD" }, now: LATER });
  assert.equal(stale.status, "challenge");
  assert.match(stale.message, /expired/);
});

test("a passkey mandate is bound to the mandate hash", async () => {
  const gate = openGate({ listen: true });
  await gate.ready;
  const page = gate.page();
  assert.ok(page);
  gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1001", amount: "12.50", currency: "USD" }, now: NOW });
  const item = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(item);
  const { privateKey, raw } = ed25519();
  const credentialId = randomBytes(16);
  const origin = page.origin;
  const enrolled = await fetch(`${page.url}/enroll`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({
      id: item.id,
      nonce: item.nonce,
      credentialId: base64url(credentialId),
      clientDataJSON: base64url(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: challengeOf(item.actionHash), origin }))),
      attestationObject: base64url(attestation(attestedAuthData(credentialId, raw))),
    }),
  });
  assert.equal(enrolled.ok, true, await enrolled.clone().text());
  const preview = await fetch(`${page.url}/mandate`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ id: item.id, nonce: item.nonce, method: "webauthn", maxCount: 2 }),
  });
  const previewBody = await preview.json() as { ok: boolean; termsHash?: string; message?: string };
  assert.equal(preview.ok, true, previewBody.message);
  assert.ok(previewBody.termsHash);
  const getData = JSON.stringify({ type: "webauthn.get", challenge: challengeOf(previewBody.termsHash), origin });
  const assertionAuth = assertionAuthData();
  const signature = sign(null, Buffer.concat([assertionAuth, createHash("sha256").update(getData).digest()]), privateKey);
  const decided = await fetch(`${page.url}/decision`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({
      id: item.id,
      nonce: item.nonce,
      decision: "approve_mandate",
      method: "webauthn",
      assertion: {
        credentialId: base64url(credentialId),
        authenticatorData: base64url(assertionAuth),
        clientDataJSON: base64url(Buffer.from(getData)),
        signature: base64url(signature),
      },
    }),
  });
  assert.equal(decided.ok, true, await decided.clone().text());
  const ran = gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1001", amount: "12.50", currency: "USD" }, now: NOW });
  assert.equal(ran.status, "approved", ran.message);
  const mandateFile = join(gate.keyPath()?.replace(/approver\.key$/, "") ?? "", "mandates.jsonl");
  const mandate = verifyMandate(JSON.parse(readLast(mandateFile)));
  assert.equal(mandate.ok, true);
  if (mandate.ok && mandate.mandate.proof) {
    assert.equal(verifyWebAuthnAssertion(mandate.mandate.proof, previewBody.termsHash).ok, true);
    assert.equal(verifyWebAuthnAssertion(mandate.mandate.proof, `${previewBody.termsHash}0`).ok, false);
  }
  gate.close();
});

test("a signer outside the process publishes a chain the agent cannot rewind", () => {
  const home = mkdtempSync(join(tmpdir(), "gatepass-witness-"));
  const keyFile = join(home, "witness.key");
  writeFileSync(keyFile, randomBytes(32), { mode: 0o600 });
  const signer = spawnOutsideSigner(keyFile);
  const witness = fileWitness(join(home, "witness"));
  const gate = openGate({ keyDir: join(home, "agent"), outsideSigner: signer, witness, defaultDeny: true });
  gate.noteTools([{ name: "read_balance", description: "Read", inputSchema: { type: "object" }, annotations: { readOnlyHint: true } }]);
  const first = gate.review({ tool: "read_balance", args: { label: "main" }, now: NOW });
  const firstCheckpoint = JSON.parse(JSON.stringify(readCheckpoint(home))) as unknown;
  const firstProof = JSON.parse(JSON.stringify(witness.latest())) as unknown;
  const second = gate.review({ tool: "read_balance", args: { label: "other" }, now: NOW });
  assert.equal(first.status, "approved");
  assert.equal(second.status, "approved");
  assert.equal(first.record?.publicKey, signer.publicKey);
  assert.notEqual(signer.publicKey, publicKeyHex(new Uint8Array(readFileSync(join(home, "agent", "approver.key")))));
  assert.equal(first.record?.seq, 1);
  assert.equal(second.record?.seq, 2);
  const proof = witness.latest();
  assert.ok(proof);
  const intact = verifyWitnessedChain({ records: [first.record!, second.record!], checkpoint: readCheckpoint(home), proof });
  assert.equal(intact.ok, true, intact.errors.join(","));
  const truncated = verifyWitnessedChain({ records: [first.record!], checkpoint: readCheckpoint(home), proof });
  assert.equal(truncated.ok, false);
  assert.ok(truncated.errors.includes("truncated"));
  const earlier = JSON.parse(JSON.stringify(readCheckpoint(home))) as { signature: string; payloadHash: string };
  const forged = { ...earlier, signature: `${earlier.signature.slice(0, -1)}${earlier.signature.endsWith("a") ? "b" : "a"}` };
  assert.equal(verifyCheckpoint(forged).ok, false);
  const wrongProof = { ...proof, checkpointHash: `sha256:${"ab".repeat(32)}` };
  const swappedProof = verifyWitnessedChain({ records: [first.record!, second.record!], checkpoint: readCheckpoint(home), proof: wrongProof });
  assert.ok(swappedProof.errors.includes("witness_mismatch"));
  const rewound = verifyWitnessedChain({ records: [first.record!, second.record!], checkpoint: firstCheckpoint, proof: firstProof });
  assert.equal(rewound.ok, false);
  assert.ok(rewound.errors.includes("truncated"));
  const unlinked = { ...second.record!, prevHash: null };
  const broken = verifyWitnessedChain({ records: [first.record!, unlinked], checkpoint: readCheckpoint(home), proof });
  assert.ok(broken.errors.includes("chain_broken"));

  const git = gitWitness(join(home, "git"));
  const again = openGate({ keyDir: join(home, "agent-git"), outsideSigner: signer, witness: git });
  const row = again.review({ tool: "read_balance", args: { label: "main" }, now: NOW });
  assert.equal(row.status, "approved", row.message);
  const gitProof = git.latest();
  assert.equal(gitProof?.witness, "git");
  assert.equal(typeof gitProof?.body.commit, "string");

  const rekor = rekorWitness({
    fetch: (url, init) => {
      assert.match(url, /\/api\/v1\/log\/entries$/);
      assert.match(init.body.toString("utf8"), /hashedrekord/);
      return { status: 200, body: { uuid: "rekor-entry-0123456789" } };
    },
  });
  const stamped = rekor.publish(readCheckpointObject(join(home, "witness")));
  assert.equal(stamped.witness, "rekor");
  const tokenHash = Buffer.from((readCheckpointObject(join(home, "witness")).payloadHash).slice(7), "hex");
  const token = Buffer.concat([Buffer.from("tsa"), tokenHash, Buffer.from("end")]);
  const clock = rfc3161Witness({
    fetch: () => ({ status: 200, bytes: token }),
  });
  const timed = clock.publish(readCheckpointObject(join(home, "witness")));
  assert.equal(timed.witness, "rfc3161");
  assert.ok(timeStampReq(tokenHash).length > 32);
  const mismatch = rfc3161Witness({ fetch: () => ({ status: 200, bytes: Buffer.from("no-imprint") }) });
  assert.throws(() => mismatch.publish(readCheckpointObject(join(home, "witness"))), /timestamp witness/);
});

test("a mandate refuses a path outside its prefix, a sibling prefix, and a used-up count", () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-prefix-"));
  const work = join(dir, "work");
  const sibling = join(dir, "work-evil");
  mkdirSync(work);
  mkdirSync(sibling);
  const inside = join(work, "notes.txt");
  const outside = join(dir, "secret.txt");
  const beside = join(sibling, "notes.txt");
  writeFileSync(inside, "notes");
  writeFileSync(outside, "secret");
  writeFileSync(beside, "beside");
  const gate = openGate({ defaultDeny: true });
  gate.noteTools([WRITE]);
  const args = { path: inside };
  assert.equal(gate.review({ tool: "write_file", args, now: NOW }).status, "challenge");
  const pending = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(pending);
  const hidden = { path: join(work, "..", "secret.txt") };
  assert.equal(gate.review({ tool: "write_file", args: hidden, now: NOW }).status, "challenge");
  const hiddenView = gate.listPending(gate.sessionSecret())?.find((row) => row.resolved[0] === realpathSync(outside));
  assert.ok(hiddenView);
  assert.equal(hiddenView.resolved[0], realpathSync(outside));
  const signed = gate.submit(gate.sessionSecret(), {
    id: pending.id,
    nonce: pending.nonce,
    decision: "approve_mandate",
    method: "ed25519",
    maxCount: 1,
    pathPrefixes: [realpathSync(work)],
  });
  assert.equal(signed.ok, true, signed.message);
  const ran = gate.review({ tool: "write_file", args, now: NOW });
  assert.equal(ran.status, "approved", ran.message);
  const escaped = gate.review({ tool: "write_file", args: hidden, now: NOW });
  assert.equal(escaped.status, "challenge");
  assert.match(escaped.message, /outside the mandate/);
  const neighbor = gate.review({ tool: "write_file", args: { path: beside }, now: NOW });
  assert.equal(neighbor.status, "challenge");
  assert.match(neighbor.message, /outside the mandate/);
  writeFileSync(join(work, "other.txt"), "other");
  const counted = gate.review({ tool: "write_file", args: { path: join(work, "other.txt") }, now: NOW });
  assert.equal(counted.status, "challenge");
  assert.match(counted.message, /no uses left/);
});

test("mandate gap names the field that fell outside", () => {
  const terms = {
    v: 1 as const,
    kind: "gatepass.mandate" as const,
    id: "md_sample_cap",
    tools: ["issue_refund"],
    currency: "USD",
    maxAmount: "10.00",
    maxCount: 1,
    expiresAt: "2026-11-09T15:15:00.000Z",
    argumentLimits: [],
    pathPrefixes: [],
    toolDefinitionHashes: [],
    approverId: "local_key",
    approverLabel: "Local key",
  };
  const call = {
    tool: "issue_refund",
    args: {},
    amount: "12.50",
    currency: "USD",
    resolvedTargets: [],
    toolDefinitionHash: null,
    nowMs: Date.parse(NOW),
    usedCount: 0,
  };
  assert.equal(mandateGap(terms, call), "amount");
  assert.equal(mandateGap(terms, { ...call, amount: "10.00", usedCount: 1 }), "count");
});

function readCheckpoint(home: string) {
  return readCheckpointObject(join(home, "witness"));
}

function readCheckpointObject(directory: string) {
  const text = readFile(join(directory, "checkpoint.json"));
  return JSON.parse(text) as { payloadHash: string };
}

function readFile(file: string): string {
  return readFileSync(file, "utf8");
}

function readLast(file: string): string {
  const lines = readFile(file).trim().split("\n");
  return lines.at(-1) ?? "";
}

function challengeOf(value: string): string {
  return base64url(Buffer.from(value));
}

function ed25519() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" });
  return { privateKey, raw: spki.subarray(spki.length - 32) };
}

function attestedAuthData(credentialId: Uint8Array, rawPublic: Uint8Array): Buffer {
  return Buffer.concat([
    createHash("sha256").update("localhost").digest(),
    Buffer.from([0x45]),
    Buffer.from([0, 0, 0, 1]),
    Buffer.alloc(16),
    Buffer.from([0, credentialId.length]),
    credentialId,
    coseEd25519(rawPublic),
  ]);
}

function assertionAuthData(): Buffer {
  return Buffer.concat([
    createHash("sha256").update("localhost").digest(),
    Buffer.from([0x05]),
    Buffer.from([0, 0, 0, 2]),
  ]);
}

function coseEd25519(raw: Uint8Array): Buffer {
  return Buffer.concat([
    Buffer.from([0xa4, 0x01, 0x01, 0x03, 0x27, 0x20, 0x06, 0x21, 0x58, 0x20]),
    raw,
  ]);
}

function attestation(authData: Buffer): Buffer {
  const fmt = Buffer.concat([Buffer.from([0x63]), Buffer.from("fmt"), Buffer.from([0x64]), Buffer.from("none")]);
  const stmt = Buffer.concat([Buffer.from([0x67]), Buffer.from("attStmt"), Buffer.from([0xa0])]);
  const dataKey = Buffer.concat([Buffer.from([0x68]), Buffer.from("authData")]);
  const data = Buffer.concat([Buffer.from([0x58, authData.length]), authData]);
  return Buffer.concat([Buffer.from([0xa3]), fmt, stmt, dataKey, data]);
}

