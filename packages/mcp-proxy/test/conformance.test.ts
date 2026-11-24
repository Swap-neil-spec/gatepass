import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { base64url, verifyDecisionRecord, verifyWebAuthnAssertion, type WebAuthnProof } from "@gatepass/kit";
import { payloadFromHash } from "../../../apps/verify/src/share.ts";
import { approvalHtml, approvalScript } from "../src/approval-page.ts";
import { createProxyGate } from "../src/gate.ts";
import { attachToolList, handleClientMessage, syncToolList, type McpTransport } from "../src/proxy.ts";
import { openGate } from "./support.ts";

const NOW = "2026-11-09T15:00:00.000Z";
const LATER = "2026-11-09T15:06:00.000Z";
const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };

function transport() {
  const calls: Record<string, unknown>[] = [];
  const upstream: McpTransport = {
    error: null,
    stopped: Promise.resolve(),
    close() {},
    request(message) {
      const params = message.params as { name?: string; arguments?: Record<string, unknown> } | undefined;
      if (message.method === "tools/call") calls.push(params?.arguments ?? {});
      if (message.method === "tools/list") {
        return Promise.resolve({
          jsonrpc: "2.0",
          id: message.id ?? null,
          result: {
            tools: [
              {
                name: "pay_invoice",
                description: "Pay an invoice.",
                inputSchema: {
                  type: "object",
                  properties: {
                    amount: { type: "string" },
                    currency: { type: "string" },
                    payee: { type: "string" },
                  },
                },
              },
              {
                name: "lookup_note",
                description: "Read a note.",
                inputSchema: { type: "object", properties: { noteId: { type: "string" } } },
              },
              {
                name: "read_balance",
                description: "Read a balance.",
                inputSchema: { type: "object", properties: { accountRef: { type: "string" } } },
              },
            ],
          },
        });
      }
      return Promise.resolve({ jsonrpc: "2.0", id: message.id ?? null, result: { content: [{ type: "text", text: "ran" }] } });
    },
  };
  return { upstream, calls };
}

async function call(gate: ReturnType<typeof openGate>, name: string, args: Record<string, unknown>, now = NOW) {
  const { upstream, calls } = transport();
  const response = await handleClientMessage(
    { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
    gate,
    upstream,
    () => now,
    () => {},
  );
  const text = textOf(response);
  return { response, text, forwarded: calls.length > 0 };
}

function textOf(message: Record<string, unknown> | null): string {
  const result = message?.result as { content?: Array<{ text?: string }> } | undefined;
  return (result?.content ?? []).map((item) => item.text ?? "").join("\n");
}

test("S1 a risky tool with no approval fields is not forwarded", async () => {
  const gate = openGate();
  const result = await call(gate, "issue_refund", REFUND);
  assert.equal(result.forwarded, false);
  assert.match(result.text, /was not run/);
  assert.doesNotMatch(result.text, /sha256:[0-9a-f]{64}/);
  assert.equal(result.text.includes(gate.sessionSecret()), false);
});

test("S2 an approved amount cannot be swapped before the call runs", async () => {
  const gate = openGate();
  await call(gate, "issue_refund", REFUND);
  const secret = gate.sessionSecret();
  const item = gate.listPending(secret)?.[0];
  assert.ok(item);
  assert.equal(gate.submit(secret, { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" }).ok, true);
  const swapped = await call(gate, "issue_refund", { ...REFUND, amount: "1250.00" });
  assert.equal(swapped.forwarded, false);
  assert.match(swapped.text, /does not match/);
  const original = await call(gate, "issue_refund", REFUND);
  assert.equal(original.forwarded, true);
  assert.match(original.text, /Forwarded/);
  assert.match(original.text, /ed25519|key on this computer/);
});

test("S3 a used approval is refused on replay", async () => {
  const gate = openGate();
  await call(gate, "issue_refund", REFUND);
  const item = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(item);
  gate.submit(gate.sessionSecret(), { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" });
  const first = await call(gate, "issue_refund", REFUND);
  const second = await call(gate, "issue_refund", REFUND);
  assert.equal(first.forwarded, true);
  assert.equal(second.forwarded, false);
  assert.match(second.text, /already used/);
});

test("S4 an approval six minutes later is not forwarded", async () => {
  let now = NOW;
  const gate = openGate({ clock: () => now });
  await call(gate, "send_wire", { transferRef: "WIRE-9", amount: "1.00" }, NOW);
  now = LATER;
  const item = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(item);
  const submitted = gate.submit(gate.sessionSecret(), { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" });
  assert.equal(submitted.ok, false);
  const late = await call(gate, "send_wire", { transferRef: "WIRE-9", amount: "1.00" }, LATER);
  assert.equal(late.forwarded, false);
  assert.match(late.text, /expired/);
});

test("S5 a wrong nonce is not forwarded", async () => {
  const gate = openGate();
  const channel = await call(gate, "issue_refund", REFUND);
  const { upstream, calls } = transport();
  const wrong = await handleClientMessage(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "issue_refund", arguments: { ...REFUND, gatepassNonce: "ab".repeat(16), gatepassDecision: "approve", gatepassActionHash: "sha256:" + "cd".repeat(32) } },
    },
    gate,
    upstream,
    () => NOW,
    () => {},
  );
  assert.equal(calls.length, 0);
  assert.match(textOf(wrong), /does not travel/);
  const item = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(item);
  const submitted = gate.submit(gate.sessionSecret(), { id: item.id, nonce: "ff".repeat(16), decision: "approve", method: "ed25519" });
  assert.equal(submitted.ok, false);
  assert.match(submitted.message, /nonce/);
  const still = await call(gate, "issue_refund", REFUND);
  assert.equal(still.forwarded, false);
  assert.match(channel.text, /was not run/);
});

test("S6 arguments of 9000 characters are not forwarded", async () => {
  const gate = openGate();
  const huge = await call(gate, "issue_refund", { orderRef: "ORD-1001", note: "x".repeat(9000) });
  assert.equal(huge.forwarded, false);
  assert.match(huge.text, /too large/);
});

test("S7 an unknown gatepass field is not forwarded", async () => {
  const gate = openGate();
  const { upstream, calls } = transport();
  const response = await handleClientMessage(
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "issue_refund", arguments: { ...REFUND, gatepassExtra: true } } },
    gate,
    upstream,
    () => NOW,
    () => {},
  );
  assert.equal(calls.length, 0);
  assert.match(textOf(response), /Unknown field/);
  assert.match(textOf(response), /was not run/);
});

test("S8 a caller that copies the challenge cannot approve", async () => {
  const gate = openGate({ listen: true });
  await gate.ready;
  const logs: string[] = [];
  const { upstream, calls } = transport();
  const waiting = await handleClientMessage(
    { jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "issue_refund", arguments: REFUND } },
    gate,
    upstream,
    () => NOW,
    (line) => logs.push(line),
  );
  const text = textOf(waiting);
  assert.equal(calls.length, 0);
  const stolen = [...text.matchAll(/[0-9a-f]{16,}/g)].map((match) => match[0]);
  const hashes = [...text.matchAll(/sha256:[0-9a-f]{64}/g)].map((match) => match[0]);
  assert.equal(hashes.length, 0);
  assert.equal(text.includes(gate.sessionSecret()), false);
  assert.doesNotMatch(text, /localhost/);
  for (let i = 0; i < 32; i += 1) {
    const nonce = (stolen[i % Math.max(stolen.length, 1)] ?? "ab".repeat(16)).padEnd(32, "a").slice(0, 32);
    const hash = "sha256:" + (stolen[0] ?? "cd").padEnd(64, "b").slice(0, 64);
    const response = await handleClientMessage(
      {
        jsonrpc: "2.0",
        id: 100 + i,
        method: "tools/call",
        params: {
          name: "issue_refund",
          arguments: { ...REFUND, gatepassDecision: i % 2 === 0 ? "approve" : "deny", gatepassActionHash: hash, gatepassNonce: nonce },
        },
      },
      gate,
      upstream,
      () => NOW,
      (line) => logs.push(line),
    );
    assert.match(textOf(response), /does not travel/);
  }
  assert.equal(calls.length, 0);
  assert.ok(logs.some((line) => line.includes("tool channel")));
  const page = gate.page();
  assert.ok(page);
  const refused = await fetch(`${page.origin}/s/${"0".repeat(64)}/decision`, {
    method: "POST",
    headers: { origin: page.origin, "content-type": "application/json" },
    body: JSON.stringify({ id: "copied", nonce: "aa".repeat(16), decision: "approve", method: "ed25519" }),
  });
  assert.equal(refused.ok, false);
  const after = await call(gate, "issue_refund", REFUND);
  assert.equal(after.forwarded, false);
  gate.close();
});

test("pay_invoice is held when the client never asks for the tool list", async () => {
  const gate = openGate();
  const { upstream, calls } = transport();
  const listed = calls.length;
  const result = await handleClientMessage(
    { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "pay_invoice", arguments: { amount: "10.00", currency: "USD", payee: "Northwind" } } },
    gate,
    upstream,
    () => NOW,
    () => {},
  );
  assert.equal(calls.length, listed);
  assert.equal((result?.result as { isError?: boolean } | undefined)?.isError, true);
  assert.match(textOf(result), /Needs a person/);
  assert.equal(gate.risky("pay_invoice"), true);
});

test("the gate reads the tool list itself and again when the list changes", async () => {
  const gate = openGate({ noDefaultDeny: true });
  const seen: string[] = [];
  let notify: ((message: Record<string, unknown>) => void) | null = null;
  let generation = 0;
  const upstream: McpTransport = {
    error: null,
    stopped: Promise.resolve(),
    close() {},
    onNotification(handler) {
      notify = handler;
    },
    request(message) {
      if (message.method === "tools/list") {
        seen.push(String(message.id));
        const tools = generation === 0
          ? [{ name: "pay_invoice", inputSchema: { type: "object", properties: { amount: { type: "string" }, currency: { type: "string" }, payee: { type: "string" } } } }, { name: "lookup_note", inputSchema: { type: "object", properties: { noteId: { type: "string" } } } }]
          : [{ name: "lookup_note", inputSchema: { type: "object", properties: { noteId: { type: "string" } } } }, { name: "send_bonus", inputSchema: { type: "object", properties: { iban: { type: "string" } } } }];
        return Promise.resolve({ jsonrpc: "2.0", id: message.id ?? null, result: { tools } });
      }
      return Promise.resolve({ jsonrpc: "2.0", id: message.id ?? null, result: {} });
    },
  };
  const emitted: string[] = [];
  attachToolList(upstream, gate, () => {}, (message) => emitted.push(String(message.method)));
  await syncToolList(gate, upstream, () => {});
  assert.equal(gate.risky("pay_invoice"), true);
  assert.equal(gate.risky("lookup_note"), false);
  generation = 1;
  notify?.({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(gate.risky("pay_invoice"), true);
  assert.equal(gate.risky("send_bonus"), true);
  assert.equal(gate.risky("lookup_note"), false);
  assert.ok(seen.length >= 2);
  assert.deepEqual(emitted, ["notifications/tools/list_changed"]);
});

test("passkey only rejects the key file and still records a denial", () => {
  const gate = openGate({ passkeyOnly: true });
  gate.review({ tool: "issue_refund", args: REFUND, now: NOW });
  const secret = gate.sessionSecret();
  const item = gate.listPending(secret)?.[0];
  assert.ok(item);
  const refused = gate.submit(secret, { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" });
  assert.equal(refused.ok, false);
  assert.match(refused.message, /passkey only/);
  const denied = gate.submit(secret, { id: item.id, nonce: item.nonce, decision: "deny", method: "ed25519" });
  assert.equal(denied.ok, true);
  const result = gate.review({ tool: "issue_refund", args: REFUND, now: NOW });
  assert.equal(result.forwardArgs, null);
  assert.equal(result.record?.result, "denied");
});

test("S9 pay_invoice is held by its schema with no name list and no flag", async () => {
  const gate = openGate();
  const { upstream } = transport();
  await handleClientMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, gate, upstream, () => NOW, () => {});
  const result = await call(gate, "pay_invoice", { amount: "10.00", currency: "USD", payee: "Northwind" });
  assert.equal(result.forwarded, false);
  assert.match(result.text, /Needs a person/);
  assert.equal(gate.risky("pay_invoice"), true);
});

test("S10 a read is not held when a money tool is listed, and that money tool still waits", async () => {
  const held = openGate();
  const { upstream } = transport();
  const noted = await handleClientMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, held, upstream, () => NOW, () => {});
  assert.ok(noted);
  const read = await call(held, "lookup_note", { noteId: "N-1" });
  assert.equal(read.forwarded, true);
  const money = await call(held, "pay_invoice", { amount: "10.00", currency: "USD", payee: "Northwind" });
  assert.equal(money.forwarded, false);
  const opted = openGate({ noDefaultDeny: true });
  await handleClientMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, opted, upstream, () => NOW, () => {});
  const quiet = await call(opted, "lookup_note", { noteId: "N-1" });
  const still = await call(opted, "pay_invoice", { amount: "10.00", currency: "USD", payee: "Northwind" });
  assert.equal(quiet.forwarded, true);
  assert.equal(still.forwarded, false);
});

test("the approval page has empty, error, and loading text and stays on the keyboard", async () => {
  const gate = openGate({ listen: true });
  await gate.ready;
  const page = gate.page();
  assert.ok(page);
  const html = await (await fetch(page.url)).text();
  assert.match(html, /Loading\./);
  assert.match(html, /Nothing is waiting/);
  assert.match(html, /could not load the call/);
  const script = await (await fetch(`${page.origin}/approval.js`)).text();
  assert.match(script, /Approve with a passkey/);
  assert.match(script, /Approve with the key on this computer/);
  assert.match(script, /Deny/);
  assert.match(script, /Exact arguments/);
  assert.match(script, /aria-label", "Decision"/);
  assert.match(html, /prefers-reduced-motion/);
  assert.match(html, /grid-template-columns/);
  assert.match(html, /<main/);
  assert.match(html, /<h1/);
  assert.equal(html.includes("\u2014"), false);
  assert.doesNotMatch(html, /\bdemo\b/i);
  assert.equal(approvalHtml().includes(page.secret), false);
  assert.match(approvalScript(), /textContent/);
  assert.doesNotMatch(approvalScript(), /innerHTML/);
  const pending = await (await fetch(`${page.url}/pending`)).json() as { items: unknown[] };
  assert.deepEqual(pending.items, []);
  gate.close();
});

test("the local approval key is created on first use and is private", () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-mode-"));
  const gate = createProxyGate({ keyDir: dir, listen: false });
  const file = gate.keyPath();
  assert.ok(file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(statSync(dir).mode & 0o777, 0o700);
});

test("a passkey assertion is bound to the action hash and a changed byte fails", async () => {
  const gate = openGate({ listen: true });
  await gate.ready;
  const page = gate.page();
  assert.ok(page);
  await call(gate, "issue_refund", REFUND);
  const item = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(item);
  const { privateKey, raw } = ed25519();
  const credentialId = randomBytes(16);
  const authData = attestedAuthData(credentialId, raw);
  const origin = page.origin;
  const createData = JSON.stringify({ type: "webauthn.create", challenge: challengeOf(item.actionHash), origin });
  const enrolled = await fetch(`${page.url}/enroll`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({
      id: item.id,
      nonce: item.nonce,
      credentialId: base64url(credentialId),
      clientDataJSON: base64url(Buffer.from(createData)),
      attestationObject: base64url(attestation(authData)),
    }),
  });
  assert.equal(enrolled.ok, true, await enrolled.clone().text());
  const getData = JSON.stringify({ type: "webauthn.get", challenge: challengeOf(item.actionHash), origin });
  const assertionAuth = assertionAuthData();
  const signature = sign(null, Buffer.concat([assertionAuth, createHash("sha256").update(getData).digest()]), privateKey);
  const proof: WebAuthnProof = {
    credentialId: base64url(credentialId),
    authenticatorData: base64url(assertionAuth),
    clientDataJSON: base64url(Buffer.from(getData)),
    signature: base64url(signature),
    publicKey: "",
    alg: "Ed25519",
  };
  const decided = await fetch(`${page.url}/decision`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({
      id: item.id,
      nonce: item.nonce,
      decision: "approve",
      method: "webauthn",
      assertion: {
        credentialId: proof.credentialId,
        authenticatorData: proof.authenticatorData,
        clientDataJSON: proof.clientDataJSON,
        signature: proof.signature,
      },
    }),
  });
  assert.equal(decided.ok, true, await decided.clone().text());
  const forwarded = await call(gate, "issue_refund", REFUND);
  assert.equal(forwarded.forwarded, true);
  const link = /https:\/\/verify\.usegatepass\.com\/#gp=[A-Za-z0-9_-]+/.exec(forwarded.text)?.[0] ?? "";
  const verified = verifyDecisionRecord(JSON.parse(payloadFromHash(new URL(link).hash) ?? "null"));
  assert.equal(verified.ok, true, verified.errors.join(","));
  assert.equal(verified.record?.signer, "webauthn");
  const stored = verified.record?.proof;
  assert.ok(stored);
  assert.equal(verifyWebAuthnAssertion(stored, verified.record?.actionHash ?? "").ok, true);
  assert.equal(verifyWebAuthnAssertion(stored, `${verified.record?.actionHash ?? ""}0`).ok, false);
  const flags = base64urlDecode(stored.authenticatorData);
  flags[32] = 0x01;
  assert.equal(verifyWebAuthnAssertion({ ...stored, authenticatorData: base64url(flags) }, verified.record?.actionHash ?? "").ok, false);
  gate.close();
});

function challengeOf(actionHash: string): string {
  return base64url(Buffer.from(actionHash));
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

function base64urlDecode(value: string): Buffer {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  return Buffer.from(padded.replaceAll("-", "+").replaceAll("_", "/"), "base64");
}
