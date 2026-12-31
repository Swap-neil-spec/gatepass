import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DEMO_APPROVER_ID,
  actionParametersDigest,
  bindPasskeyDecision,
  createSoftwarePasskey,
  exactActionChallenge,
  verifyPasskeyDecision,
} from "@gatepass/kit";
import { checkRecord, issueDeskRecord, verdictSamples } from "../src/decide.js";
import { challengeBinds, verifyBrowserSignature } from "../src/signature.js";
import { DEMO_LINES, GUIDE } from "../src/demo-copy.js";
import { PENDING, exactAction, pendingById, shortActionHash, waitingItems, withArgs } from "../src/queue.js";

const NOW = "2026-12-10T15:02:00.000Z";
const NONCE = new Uint8Array(16).fill(4);

test("an approval of the exact wire verifies", async () => {
  const item = pendingById("wire-4401");
  assert.ok(item);
  const record = issueDeskRecord(item, "approve", NOW);
  const action = exactAction(item);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const assertion = passkey.assertExactAction(action, NONCE);
  const challenge = Buffer.from(JSON.parse(Buffer.from(assertion.clientDataJSON, "base64url").toString("utf8")).challenge, "base64url");
  const digest = actionParametersDigest(action).bytes;
  assert.equal(Buffer.compare(challenge, Buffer.from(exactActionChallenge(action, NONCE))), 0);
  assert.notEqual(Buffer.compare(challenge.subarray(0, digest.length), Buffer.from(digest)), 0);
  const check = verifyPasskeyDecision(bindPasskeyDecision(record, assertion), action, [passkey.registration], { nonce: NONCE });
  assert.deepEqual(check.errors, []);
  assert.equal(await verifyBrowserSignature(assertion, passkey.registration.publicKey), true);
  const verified = checkRecord(record, item.args);
  assert.equal(verified.status, "Valid");
  assert.equal(record.presence, "webauthn_local");
  assert.equal(record.approverId, DEMO_APPROVER_ID);
  assert.equal(record.result, "would_have_sent");
  const samples = verdictSamples(record, item.args).map((sample) => sample.status);
  assert.deepEqual(samples, ["Valid", "Tampered", "Revoked", "Rejected"]);
});

test("a one cent drift fails the passkey and the checker", () => {
  const item = pendingById("wire-4401");
  assert.ok(item);
  const record = issueDeskRecord(item, "approve", NOW);
  const action = exactAction(item);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const bound = bindPasskeyDecision(record, passkey.assertExactAction(action, NONCE));
  const drifted = withArgs(item, { ...item.args, amount: "250.01" });
  const moved = verifyPasskeyDecision(bound, exactAction(drifted), [passkey.registration], { nonce: NONCE });
  assert.equal(moved.ok, false);
  assert.ok(moved.errors.includes("challenge_mismatch"));
  assert.ok(moved.errors.includes("args_mismatch"));
  assert.equal(moved.errors.includes("signature_mismatch"), false);
  assert.equal(checkRecord(record, drifted.args).status, "Tampered");
  assert.notEqual(shortActionHash(item), shortActionHash(drifted));
});

test("a denial is a signed record and the queue stays synthetic", () => {
  const item = pendingById("payee-4408");
  assert.ok(item);
  const record = issueDeskRecord(item, "deny", NOW);
  assert.equal(record.result, "denied");
  assert.equal(record.approverId, null);
  assert.equal(checkRecord(record, item.args).status, "Valid");
  const action = exactAction(item);
  const passkey = createSoftwarePasskey(DEMO_APPROVER_ID);
  const assertion = passkey.assertExactAction(action, NONCE);
  const check = verifyPasskeyDecision(bindPasskeyDecision(record, assertion), action, [passkey.registration], { nonce: NONCE });
  assert.deepEqual(check.errors, ["approver_mismatch"]);
  assert.equal(challengeBinds(assertion, action, NONCE), true);
  assert.equal(challengeBinds(assertion, exactAction(withArgs(item, { ...item.args, payee: "Other Desk" })), NONCE), false);
  assert.deepEqual(
    PENDING.map((row) => row.actionType),
    ["wire", "ACATS", "payee change"],
  );
});

test("the introduction is three steps and the demo names the exact wire", () => {
  assert.equal(GUIDE.length, 3);
  assert.match(GUIDE[1]?.body ?? "", /\$250\.00/);
  assert.match(GUIDE[1]?.body ?? "", /\$250\.01/);
  const text = [...GUIDE.map((step) => `${step.title} ${step.body}`), ...DEMO_LINES].join("\n");
  assert.equal(text.includes("\u2014"), false);
  assert.match(DEMO_LINES.join("\n"), /http:\/\/localhost:4177/);
  assert.equal(waitingItems({ "wire-4401": "approve", "acats-4402": "deny", "payee-4408": "approve" }).length, 0);
  assert.equal(waitingItems({ "wire-4401": "approve" }).length, 2);
});

test("the service worker caches the shell that holds the verifier", () => {
  const worker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")) as {
    display: string;
    icons: { sizes: string }[];
  };
  assert.match(worker, /const VERSION = "3"/);
  assert.match(worker, /SKIP_WAITING/);
  assert.match(worker, /new URL\(/);
  assert.equal(worker.includes(".includes("), false);
  for (const path of ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"]) {
    assert.equal(worker.includes(path), true);
  }
  assert.equal(manifest.display, "standalone");
  assert.deepEqual(
    manifest.icons.map((icon) => icon.sizes),
    ["192x192", "512x512"],
  );
  const item = pendingById("acats-4402");
  assert.ok(item);
  const record = issueDeskRecord(item, "approve", NOW);
  assert.equal(checkRecord(record, item.args).status, "Valid");
});
