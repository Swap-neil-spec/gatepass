import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { readAmount } from "../src/amount.ts";
import { defaultCallPolicy, defaultPolicyDocument, loadCallPolicy } from "../src/call-policy.ts";
import { classifyCall, factsFromTool } from "../src/classify.ts";
import { createBuiltinAdapter, runConformance } from "../src/conformance.ts";
import { exportEvidence } from "../src/evidence.ts";
import { parseLaunch } from "../src/cli.ts";
import { openGate } from "./support.ts";

const NOW = "2026-11-09T15:00:00.000Z";

test("the shipped policy file matches the built-in policy", () => {
  const file = JSON.parse(readFileSync(new URL("../policy/default.json", import.meta.url), "utf8")) as unknown;
  const fromFile = loadCallPolicy(JSON.stringify(file));
  const builtin = loadCallPolicy(JSON.stringify(defaultPolicyDocument()));
  assert.equal(fromFile.ok, true);
  assert.equal(builtin.ok, true);
  if (fromFile.ok && builtin.ok) assert.equal(fromFile.policy.digest, builtin.policy.digest);
  assert.equal(defaultCallPolicy().version, "2026-11-17");
});

test("a policy that does not parse fails closed", () => {
  const bad = loadCallPolicy("{");
  assert.equal(bad.ok, false);
  const gate = openGate({ policyText: "{\"id\":\"nope\"}" });
  assert.equal(gate.policyStatus().ok, false);
  const waiting = gate.review({ tool: "issue_refund", args: { orderRef: "ORD-1", amount: "5.00", currency: "USD" }, now: NOW });
  assert.equal(waiting.status, "challenge");
  const item = gate.listPending(gate.sessionSecret())?.[0];
  assert.ok(item);
  const budget = gate.submit(gate.sessionSecret(), { id: item.id, nonce: item.nonce, decision: "approve_budget", method: "ed25519" });
  assert.equal(budget.ok, false);
  assert.match(budget.message, /budget/);
});

test("generic writes, reads, and destructive calls classify from arguments", () => {
  const generic = factsFromTool({
    name: "stripe_api_write",
    inputSchema: { type: "object", properties: { method: { type: "string" }, path: { type: "string" } } },
  });
  const refund = classifyCall({
    tool: "stripe_api_write",
    args: { method: "POST", path: "/v1/refunds", parameters: { amount: 900000, currency: "usd" } },
    facts: generic,
    riskyNames: new Set(),
  });
  assert.equal(refund.kind, "money");
  const listed = classifyCall({
    tool: "stripe_api_write",
    args: { method: "GET", path: "/v1/refunds" },
    facts: generic,
    riskyNames: new Set(),
  });
  assert.equal(listed.kind, "read");
  const unknown = classifyCall({
    tool: "stripe_api_write",
    args: { method: "POST", path: "/v1/coupons" },
    facts: generic,
    riskyNames: new Set(),
  });
  assert.equal(unknown.kind, "unclassified");
  const dropped = classifyCall({ tool: "drop_table", args: { statement: "DROP TABLE ledger" }, facts: null, riskyNames: new Set() });
  assert.equal(dropped.kind, "destructive");
  const note = classifyCall({
    tool: "lookup_note",
    args: { noteId: "N-1" },
    facts: factsFromTool({ name: "lookup_note", annotations: { readOnlyHint: true } }),
    riskyNames: new Set(["pay_invoice"]),
  });
  assert.equal(note.kind, "read");
  const amount = readAmount({ parameters: { amount: 900000, currency: "usd" } }, true);
  assert.equal(amount.ok && amount.amount?.major, "9000.00");
});

test("the conformance suite passes against this gate", async () => {
  const report = await runConformance(createBuiltinAdapter());
  assert.equal(report.ok, true, report.lines.filter((line) => line.startsWith("fail")).join("\n"));
  assert.equal(report.lines.length, 18);
});

test("evidence export writes JSON and HTML an examiner can read offline", () => {
  const home = mkdtempSync(join(tmpdir(), "gatepass-evidence-"));
  const gate = openGate({ keyDir: home });
  const refund = { orderRef: "ORD-9", amount: "12.50", currency: "USD" };
  gate.review({ tool: "issue_refund", args: refund, now: NOW });
  const secret = gate.sessionSecret();
  const item = gate.listPending(secret)?.[0];
  assert.ok(item);
  assert.equal(gate.submit(secret, { id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" }).ok, true);
  const approved = gate.review({ tool: "issue_refund", args: refund, now: NOW });
  assert.equal(approved.status, "approved");
  const deniedArgs = { orderRef: "ORD-10", amount: "4.00", currency: "USD" };
  gate.review({ tool: "issue_refund", args: deniedArgs, now: NOW });
  const deniedItem = gate.listPending(secret)?.find((row) => row.clean.orderRef === "ORD-10");
  assert.ok(deniedItem);
  gate.submit(secret, { id: deniedItem.id, nonce: deniedItem.nonce, decision: "deny", method: "ed25519" });
  gate.review({ tool: "issue_refund", args: deniedArgs, now: NOW });
  assert.equal(approved.record && gate.hold(approved.record, "2026-11-09T15:01:00.000Z").ok, true);
  const out = join(home, "pack");
  const packed = exportEvidence({ logFile: join(home, "records.jsonl"), from: "2026-11-09", to: "2026-11-09", outDir: out });
  assert.equal(packed.ok, true);
  if (!packed.ok) return;
  assert.ok(packed.summary.counts.approved >= 1);
  assert.ok(packed.summary.counts.denied >= 1);
  assert.ok(packed.summary.counts.revoked >= 1);
  assert.ok(packed.summary.policyVersions.includes("2026-11-17"));
  assert.ok(packed.summary.approvers.some((row) => row.label === "Local key"));
  const html = readFileSync(join(out, "report.html"), "utf8");
  assert.match(html, /GatePass evidence pack/);
  assert.match(html, /Local key/);
  assert.match(html, /12\.50/);
  assert.match(html, /2026-11-17/);
  assert.match(html, /Revoked/);
  assert.equal(html.includes("\u2014"), false);
  assert.doesNotMatch(html, /\bdemo\b/i);
  const records = JSON.parse(readFileSync(join(out, "records.json"), "utf8")) as unknown[];
  assert.ok(records.every((record) => verifyDecisionRecord(record).ok));
  const bad = exportEvidence({ logFile: join(out, "missing.jsonl"), from: "2026-11-09", to: "2026-11-01", outDir: out });
  assert.equal(bad.ok, false);
});

test("evidence and conformance are commands, and a bad policy path is a flag", () => {
  const evidence = parseLaunch(["evidence", "--from", "2026-11-01", "--to", "2026-11-17", "--out", "pack"]);
  assert.equal(evidence.mode, "evidence");
  const conformance = parseLaunch(["conformance"]);
  assert.equal(conformance.mode, "conformance");
  const proxy = parseLaunch(["--policy", "policy.json", "--", "node", "server.js"]);
  assert.equal(proxy.mode, "proxy");
  if (proxy.mode === "proxy") assert.equal(proxy.policy, "policy.json");
});
