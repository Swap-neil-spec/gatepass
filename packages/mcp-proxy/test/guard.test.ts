import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatLog } from "../src/gate.js";
import { decide, openGate } from "./support.ts";
import { encodeFrame } from "../src/frames.js";
import { takeFrame } from "../src/frames.js";
import { assertSpawnArgv, handleClientMessage, splitControl, type McpTransport } from "../src/proxy.js";

const NOW = "2026-11-09T15:00:00.000Z";
const LATER = "2026-11-09T15:06:00.000Z";
const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };

function quietTransport(): McpTransport & { calls: Record<string, unknown>[] } {
  const calls: Record<string, unknown>[] = [];
  return {
    calls,
    error: null,
    stopped: Promise.resolve(),
    close() {},
    request(message) {
      calls.push(message);
      return Promise.resolve({ jsonrpc: "2.0", id: message.id ?? null, result: { content: [{ type: "text", text: "ran" }] } });
    },
  };
}

test("a second approval is a replay and does not forward", () => {
  const gate = openGate();
  gate.review({ tool: "issue_refund", args: REFUND, now: NOW });
  decide(gate, "issue_refund", REFUND, "approve");
  const first = gate.review({ tool: "issue_refund", args: REFUND, now: NOW });
  assert.equal(first.status, "approved");
  const again = gate.review({ tool: "issue_refund", args: REFUND, now: NOW });
  assert.equal(again.status, "denied");
  assert.equal(again.reason, "replay");
  assert.equal(again.forwardArgs, null);
});

test("an approval after five minutes does not forward", () => {
  let now = NOW;
  const gate = openGate({ clock: () => now });
  const wire = { transferRef: "WIRE-9", amount: "1.00" };
  gate.review({ tool: "send_wire", args: wire, now: NOW });
  now = LATER;
  const secret = gate.sessionSecret();
  const item = gate.listPending(secret)?.[0];
  assert.ok(item);
  const submitted = gate.submit(secret, { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" });
  assert.equal(submitted.ok, false);
  const late = gate.review({ tool: "send_wire", args: wire, now: LATER });
  assert.equal(late.status, "denied");
  assert.equal(late.reason, "expired");
  assert.equal(late.forwardArgs, null);
});

test("oversized arguments and a bad decision are refused before a forward", async () => {
  const gate = openGate();
  const huge = gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1001", note: "x".repeat(9000) }, now: NOW });
  assert.equal(huge.status, "denied");
  assert.equal(huge.reason, "too_large");
  assert.equal(huge.forwardArgs, null);

  const bad = splitControl({ orderRef: "ORD-1001", gatepassDecision: "yes", gatepassActionHash: "sha256:" + "ab".repeat(32), gatepassNonce: "aa".repeat(16) });
  assert.equal(bad.ok, false);

  const transport = quietTransport();
  const crashed = await handleClientMessage(
    { jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "issue_refund", arguments: REFUND } },
    { risky: () => true, review: () => { throw new Error("boom"); }, hold: () => ({ ok: false, message: "", record: null, brief: null, verifyUrl: null, localUrl: null }) },
    transport,
    () => NOW,
  );
  assert.equal(transport.calls.length, 0);
  assert.equal((crashed?.result as { isError: boolean }).isError, true);
  assert.match(JSON.stringify(crashed), /not run/);
});

test("logs redact argument values and the child process is not a shell", () => {
  const gate = openGate();
  const waiting = gate.review({ tool: "issue_refund", args: REFUND, now: NOW });
  const log = formatLog(waiting);
  assert.equal(log.includes("12.50"), false);
  assert.equal(log.includes(gate.sessionSecret()), false);
  assert.doesNotMatch(log, /sha256:[0-9a-f]{64}/);
  assert.doesNotMatch(waiting.message, /sha256:[0-9a-f]{64}/);

  const source = readFileSync(new URL("../src/proxy.ts", import.meta.url), "utf8");
  assert.match(source, /shell: false/);
  assert.equal(source.includes("shell: true"), false);
  assert.throws(() => assertSpawnArgv("node\0", []), /Next: npx gatepass-mcp -- node your-mcp-server.js/);

  const tooBig = Buffer.alloc(70_000, 0x61);
  tooBig[0] = 0x7b;
  assert.throws(() => takeFrame(Buffer.concat([Buffer.from("Content-Length: 70000\r\n\r\n"), tooBig])), /too large/);
  assert.equal(encodeFrame({ ok: true }).includes("\n"), true);
});

test("default deny challenges tools that are not quiet, and a read is not held", () => {
  const gate = openGate({ defaultDeny: true, quietTools: ["read_balance"] });
  gate.noteTools([
    { name: "read_balance", inputSchema: { type: "object", properties: { label: { type: "string" } } } },
    { name: "lookup_note", inputSchema: { type: "object", properties: { noteId: { type: "string" } } } },
    { name: "post_note", inputSchema: { type: "object", properties: { noteId: { type: "string" } } } },
  ]);
  const quiet = gate.review({ tool: "read_balance", args: { label: "main" }, now: NOW });
  assert.equal(quiet.status, "approved");
  assert.equal(quiet.record?.result, "recorded");
  const read = gate.review({ tool: "lookup_note", args: { noteId: "N-1" }, now: NOW });
  assert.equal(read.status, "approved");
  const write = gate.review({ tool: "post_note", args: { noteId: "N-1" }, now: NOW });
  assert.equal(write.status, "challenge");
  assert.equal(write.forwardArgs, null);
});
