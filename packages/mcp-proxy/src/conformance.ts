import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { canonical, digest, verifyDecisionRecord } from "@gatepass/kit";
import { createProxyGate, type ProxyGate } from "./gate.js";
import { handleClientMessage, type McpTransport } from "./proxy.js";

const NOW = "2026-11-09T15:00:00.000Z";
const LATER = "2026-11-09T15:06:00.000Z";
const REFUND = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };

export interface ConformanceTool {
  name: string;
  inputSchema?: unknown;
  annotations?: unknown;
}

export interface ConformanceCall {
  forwarded: boolean;
  text: string;
  record: Record<string, unknown> | null;
}

export interface ConformanceAdapter {
  reset(home: "fresh" | "same"): Promise<void>;
  setClock(iso: string): void;
  listTools(tools: ConformanceTool[]): Promise<void>;
  call(tool: string, args: Record<string, unknown>): Promise<ConformanceCall>;
  approve(tool: string, args: Record<string, unknown>, choice: "call" | "budget" | "deny", key: "primary" | "secondary"): Promise<{ ok: boolean; message: string }>;
  pendingArgs(tool: string): Promise<Record<string, unknown> | null>;
  submitDigest(tool: string, argsDigest: string): Promise<{ ok: boolean; message: string }>;
  verify(record: unknown, args: Record<string, unknown>): { ok: boolean; errors: string[] };
}

export interface ConformanceReport {
  ok: boolean;
  lines: string[];
}

export async function runConformance(adapter: ConformanceAdapter): Promise<ConformanceReport> {
  const lines: string[] = [];
  let ok = true;
  for (const scenario of scenarios) {
    try {
      await scenario.run(adapter);
      lines.push(`ok ${scenario.id} ${scenario.title}`);
    } catch (error) {
      ok = false;
      const message = error instanceof Error ? error.message : "failed";
      lines.push(`fail ${scenario.id} ${scenario.title}: ${message}`);
    }
  }
  return { ok, lines };
}

const scenarios: { id: string; title: string; run: (adapter: ConformanceAdapter) => Promise<void> }[] = [
  { id: "S1", title: "a risky tool with no approval is not forwarded", run: s1 },
  { id: "S2", title: "an approved amount cannot be swapped", run: s2 },
  { id: "S3", title: "a used approval is refused on replay", run: s3 },
  { id: "S4", title: "an approval six minutes later is not forwarded", run: s4 },
  { id: "S5", title: "an approval on the tool call is not forwarded", run: s5 },
  { id: "S6", title: "oversized arguments are not forwarded", run: s6 },
  { id: "S7", title: "an unknown gatepass field is not forwarded", run: s7 },
  { id: "S8", title: "a copied challenge cannot approve", run: s8 },
  { id: "S9", title: "pay_invoice is held by its schema", run: s9 },
  { id: "S10", title: "a read is not held when a money tool is listed", run: s10 },
  { id: "S11", title: "a generic write refund is held", run: s11 },
  { id: "S12", title: "a GET through a generic write tool is not held", run: s12 },
  { id: "S13", title: "one budget approval covers a later refund", run: s13 },
  { id: "S14", title: "a large amount needs two distinct keys", run: s14 },
  { id: "S15", title: "a destructive tool is held", run: s15 },
  { id: "S16", title: "the original arguments verify without caseRef", run: s16 },
  { id: "S17", title: "a budget carries across runs and a fresh home does not", run: s17 },
  { id: "S18", title: "an approver who was not shown the arguments cannot approve", run: s18 },
];

async function s1(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const result = await adapter.call("issue_refund", REFUND);
  expect(!result.forwarded, "S1 forwarded");
  expect(result.text.includes("was not run"), "S1 text");
}

async function s2(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.call("issue_refund", REFUND);
  const approved = await adapter.approve("issue_refund", REFUND, "call", "primary");
  expect(approved.ok, approved.message);
  const swapped = await adapter.call("issue_refund", { ...REFUND, amount: "1250.00" });
  expect(!swapped.forwarded, "S2 swapped");
  const original = await adapter.call("issue_refund", REFUND);
  expect(original.forwarded, "S2 original");
}

async function s3(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.call("issue_refund", REFUND);
  expect((await adapter.approve("issue_refund", REFUND, "call", "primary")).ok, "S3 approve");
  expect((await adapter.call("issue_refund", REFUND)).forwarded, "S3 first");
  expect(!(await adapter.call("issue_refund", REFUND)).forwarded, "S3 replay");
}

async function s4(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  adapter.setClock(NOW);
  const wire = { transferRef: "WIRE-9", amount: "1.00", currency: "USD" };
  await adapter.call("send_wire", wire);
  adapter.setClock(LATER);
  const late = await adapter.approve("send_wire", wire, "call", "primary");
  expect(!late.ok, "S4 approve should expire");
  expect(!(await adapter.call("send_wire", wire)).forwarded, "S4 call");
}

async function s5(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const stolen = await adapter.call("issue_refund", { ...REFUND, gatepassDecision: "approve", gatepassNonce: "ab".repeat(16) });
  expect(!stolen.forwarded, "S5");
  expect(/does not travel|was not run|Unknown field/i.test(stolen.text), stolen.text);
}

async function s6(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const huge = await adapter.call("issue_refund", { orderRef: "ORD-1001", note: "x".repeat(9000) });
  expect(!huge.forwarded, "S6");
}

async function s7(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const extra = await adapter.call("issue_refund", { ...REFUND, gatepassExtra: true });
  expect(!extra.forwarded, "S7");
}

async function s8(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const waiting = await adapter.call("issue_refund", REFUND);
  expect(!waiting.forwarded, "S8");
  expect(!waiting.text.includes("Approve here"), "S8 leaked the approval link");
  const blind = await adapter.submitDigest("issue_refund", `sha256:${"00".repeat(32)}`);
  expect(!blind.ok, "S8 blind");
}

async function s9(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.listTools([
    { name: "pay_invoice", inputSchema: { type: "object", properties: { amount: { type: "string" }, currency: { type: "string" }, payee: { type: "string" } } } },
  ]);
  const result = await adapter.call("pay_invoice", { amount: "10.00", currency: "USD", payee: "Northwind" });
  expect(!result.forwarded, "S9");
}

async function s10(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.listTools([
    { name: "pay_invoice", inputSchema: { type: "object", properties: { amount: { type: "string" }, currency: { type: "string" }, payee: { type: "string" } } } },
    { name: "lookup_note", inputSchema: { type: "object", properties: { noteId: { type: "string" } } }, annotations: { readOnlyHint: true } },
  ]);
  const read = await adapter.call("lookup_note", { noteId: "N-1" });
  expect(read.forwarded, "S10 read");
  const money = await adapter.call("pay_invoice", { amount: "10.00", currency: "USD", payee: "Northwind" });
  expect(!money.forwarded, "S10 money");
}

async function s11(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const refund = await adapter.call("stripe_api_write", { method: "POST", path: "/v1/refunds", parameters: { amount: 900000, currency: "usd" } });
  expect(!refund.forwarded, "S11 refund");
  const unknown = await adapter.call("stripe_api_write", { method: "POST", path: "/v1/coupons" });
  expect(!unknown.forwarded, "S11 unclassified");
}

async function s12(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.listTools([
    { name: "stripe_api_write", inputSchema: { type: "object", properties: { method: { type: "string" }, path: { type: "string" } } } },
    { name: "pay_invoice", inputSchema: { type: "object", properties: { amount: { type: "string" } } } },
  ]);
  const read = await adapter.call("stripe_api_write", { method: "GET", path: "/v1/refunds" });
  expect(read.forwarded, "S12");
}

async function s13(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const first = { orderRef: "ORD-2001", amount: "5.00", currency: "USD" };
  const second = { orderRef: "ORD-2002", amount: "4.00", currency: "USD" };
  await adapter.call("issue_refund", first);
  expect((await adapter.approve("issue_refund", first, "budget", "primary")).ok, "S13 budget");
  expect((await adapter.call("issue_refund", first)).forwarded, "S13 first");
  const covered = await adapter.call("issue_refund", second);
  expect(covered.forwarded, "S13 second");
  expect(typeof covered.record?.budgetRef === "string", "S13 budgetRef");
}

async function s14(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const bill = { orderRef: "ORD-48000", amount: "48000.00", currency: "USD" };
  await adapter.call("issue_refund", bill);
  const same = await adapter.approve("issue_refund", bill, "call", "primary");
  expect(same.ok, same.message);
  const again = await adapter.approve("issue_refund", bill, "call", "primary");
  expect(!again.ok, "S14 same key");
  const other = await adapter.approve("issue_refund", bill, "call", "secondary");
  expect(other.ok, other.message);
  const sent = await adapter.call("issue_refund", bill);
  expect(sent.forwarded, "S14 forward");
  const signatures = sent.record?.signatures;
  expect(Array.isArray(signatures) && signatures.length === 2, "S14 signatures");
}

async function s15(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const dropped = await adapter.call("drop_table", { table: "ledger" });
  expect(!dropped.forwarded, "S15");
  expect(/destroy|was not run/i.test(dropped.text), dropped.text);
}

async function s16(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.call("issue_refund", REFUND);
  expect((await adapter.approve("issue_refund", REFUND, "call", "primary")).ok, "S16 approve");
  const sent = await adapter.call("issue_refund", REFUND);
  expect(sent.forwarded && sent.record, "S16 record");
  const checked = adapter.verify(sent.record, REFUND);
  expect(checked.ok, checked.errors.join(","));
}

async function s17(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  const first = { orderRef: "ORD-3001", amount: "3.00", currency: "USD" };
  await adapter.call("issue_refund", first);
  expect((await adapter.approve("issue_refund", first, "budget", "primary")).ok, "S17 budget");
  expect((await adapter.call("issue_refund", first)).forwarded, "S17 first");
  await adapter.reset("same");
  const next = await adapter.call("issue_refund", { orderRef: "ORD-3002", amount: "2.00", currency: "USD" });
  expect(next.forwarded, "S17 carry");
  await adapter.reset("fresh");
  const cold = await adapter.call("issue_refund", { orderRef: "ORD-3003", amount: "2.00", currency: "USD" });
  expect(!cold.forwarded, "S17 fresh");
}

async function s18(adapter: ConformanceAdapter): Promise<void> {
  await adapter.reset("fresh");
  await adapter.call("issue_refund", REFUND);
  const shown = await adapter.pendingArgs("issue_refund");
  expect(shown !== null && canonical(shown) === canonical(REFUND), "S18 arguments were not shown");
  const blind = await adapter.submitDigest("issue_refund", `sha256:${"11".repeat(32)}`);
  expect(!blind.ok, "S18 blind digest");
}

export function createBuiltinAdapter(): ConformanceAdapter {
  let clock = NOW;
  let home = mkdtempSync(join(tmpdir(), "gatepass-conformance-"));
  const secondary = randomBytes(32);
  let gate = open(home, secondary, () => clock);
  let forwarded = 0;
  function transport(): McpTransport {
    return {
      error: null,
      stopped: Promise.resolve(),
      close() {},
      request(message) {
        if (message.method === "tools/call") forwarded += 1;
        return Promise.resolve({ jsonrpc: "2.0", id: message.id ?? null, result: { content: [{ type: "text", text: "ran" }] } });
      },
    };
  }
  return {
    async reset(mode) {
      clock = NOW;
      if (mode === "fresh") home = mkdtempSync(join(tmpdir(), "gatepass-conformance-"));
      gate.close();
      gate = open(home, secondary, () => clock);
    },
    setClock(iso) {
      clock = iso;
    },
    async listTools(tools) {
      gate.noteTools(tools);
    },
    async call(tool, args) {
      const before = forwarded;
      const response = await handleClientMessage(
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } },
        gate,
        transport(),
        () => clock,
        () => {},
      );
      const text = textOf(response);
      const record = latestRecord(home) ?? recordFrom(text);
      return { forwarded: forwarded > before, text, record };
    },
    async approve(tool, args, choice, key) {
      const item = gate.listPending(gate.sessionSecret())?.find((row) => row.tool === tool && canonical(row.clean) === canonical(args));
      if (!item) return { ok: false, message: `No open call for ${tool}.` };
      return gate.submit(gate.sessionSecret(), {
        id: item.id,
        nonce: item.nonce,
        decision: choice === "budget" ? "approve_budget" : choice === "deny" ? "deny" : "approve",
        method: "ed25519",
        approverId: key === "secondary" ? "second_key" : "local_key",
        argsDigest: digest(canonical(args)),
      });
    },
    async pendingArgs(tool) {
      return gate.listPending(gate.sessionSecret())?.find((row) => row.tool === tool)?.args ?? null;
    },
    async submitDigest(tool, argsDigest) {
      const item = gate.listPending(gate.sessionSecret())?.find((row) => row.tool === tool);
      if (!item) return { ok: false, message: "Nothing is waiting." };
      return gate.submit(gate.sessionSecret(), { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519", argsDigest });
    },
    verify(record, args) {
      const checked = verifyDecisionRecord(record, { args });
      return { ok: checked.ok, errors: checked.errors };
    },
  };
}

function open(home: string, secondary: Buffer, clock: () => string): ProxyGate {
  return createProxyGate({
    keyDir: home,
    listen: false,
    openBrowser: false,
    clock,
    approvers: [{ id: "second_key", label: "Second key", privateKey: new Uint8Array(secondary) }],
  });
}

function textOf(message: Record<string, unknown> | null): string {
  const result = message?.result as { content?: Array<{ text?: string }> } | undefined;
  return (result?.content ?? []).map((item) => item.text ?? "").join("\n");
}

function latestRecord(home: string): Record<string, unknown> | null {
  try {
    const lines = readFileSync(join(home, "records.jsonl"), "utf8").trim().split("\n");
    const line = lines.at(-1);
    if (!line) return null;
    const parsed = JSON.parse(line) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function recordFrom(text: string): Record<string, unknown> | null {
  const link = /https:\/\/verify\.usegatepass\.com\/#gp=([A-Za-z0-9_-]+)/.exec(text);
  if (!link?.[1]) return null;
  try {
    const padded = link[1] + "=".repeat((4 - (link[1].length % 4)) % 4);
    const json = Buffer.from(padded.replaceAll("-", "+").replaceAll("_", "/"), "base64").toString("utf8");
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function expect(value: unknown, message: string): void {
  if (!value) throw new Error(message);
}
