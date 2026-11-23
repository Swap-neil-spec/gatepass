import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run as gatepass } from "../../cli/src/main.ts";
import { runTreasuryCall, sampleMandate } from "../../stripe-treasury/src/treasury.js";
import { NOW, outboundTransfer } from "../../stripe-treasury/src/samples.js";
import { run } from "../src/cli.js";
import { checkReceipt } from "../src/check.js";
import { decisionToAer1, readAer1 } from "../src/bridge.js";

const receipt01 = {
  id: "b6c63ac5-f324-4fa7-ad58-c4bf83faa86a",
  receipt_schema_version: "0.3",
  created_at: "2026-09-27T09:00:00.000Z",
  tool: { name: "live_price", version: "4.0.0", scope: "public" },
  provenance_class: "EXECUTED BY ZAMBO",
  canonical_bytes: "eyJ0b29sIjoibGl2ZV9wcmljZSIsImlucHV0cyI6eyJwYWlyIjoiQlRDL1VTRCJ9LCJvdXRwdXRzIjp7InByaWNlX3VzZCI6OTc0MTIuNTV9LCJtcyI6MTA4fQ==",
  output_hash: "sha256:c2258bdf9c34813a70166bc0e2d79b167f22f51a0adb67e218b5c868b911dca7",
  verification_status: "verified",
};

test("a published valid receipt passes and a changed output hash does not", () => {
  const check = checkReceipt(receipt01, JSON.stringify(receipt01));
  assert.equal(check.failures.length, 0);
  assert.equal(check.legacy, true);
  const read = readAer1(receipt01);
  assert.equal(read.ok, true);
  assert.equal(read.decision, null);
  assert.equal(read.idVerdict, "unverified");
  const tampered = { ...receipt01, output_hash: `sha256:${"0".repeat(64)}` };
  assert.ok(checkReceipt(tampered).failures.length > 0);
});

test("a Decision Record exports to an AER-1 receipt gatepass verify accepts", async () => {
  const mandate = sampleMandate();
  const result = runTreasuryCall({ mandate, call: outboundTransfer, now: NOW });
  assert.equal(result.check?.ok, true);
  const args = { caseRef: outboundTransfer.caseRef, request: outboundTransfer.request };
  const receipt = decisionToAer1(result.record, { inputs: args, source: "stripe.treasury.fixture" });
  assert.equal(receipt.provenance_class, "OBSERVED VIA GATEWAY");
  assert.equal(receipt.verification_status, "verified");
  assert.equal(JSON.stringify(receipt).includes("sk_"), false);
  const decoded = JSON.parse(Buffer.from(receipt.canonical_bytes, "base64").toString("utf8")) as {
    sent_to_stripe: boolean;
    execution: string;
  };
  assert.equal(decoded.sent_to_stripe, false);
  assert.equal(decoded.execution, "not_executed");
  const dir = mkdtempSync(join(tmpdir(), "gatepass-aer1-"));
  const decisionPath = join(dir, "decision.json");
  const receiptPath = join(dir, "aer1.json");
  const argsPath = join(dir, "args.json");
  writeFileSync(decisionPath, JSON.stringify(result.record));
  writeFileSync(argsPath, JSON.stringify(args));
  assert.equal(run(["export", decisionPath, "--out", receiptPath, "--inputs", argsPath, "--source", "stripe.treasury.fixture"]), 0);
  const written = JSON.parse(readFileSync(receiptPath, "utf8")) as { id: string };
  assert.equal(await gatepass(["verify", receiptPath, "--expected-id", written.id]), 0);
  assert.throws(() => decisionToAer1({ ...result.record, result: "executed" }));
});

test("a tampered embedded decision fails even if the wrapper is rewritten", () => {
  const mandate = sampleMandate();
  const result = runTreasuryCall({ mandate, call: outboundTransfer, now: NOW });
  const receipt = decisionToAer1(result.record, { source: "stripe.treasury.fixture" });
  const decoded = JSON.parse(Buffer.from(receipt.canonical_bytes, "base64").toString("utf8")) as { decision: { result: string } };
  decoded.decision.result = "executed";
  const bytes = Buffer.from(JSON.stringify(decoded), "utf8");
  const broken = {
    ...receipt,
    canonical_bytes: bytes.toString("base64"),
    output_hash: `sha256:${"ab".repeat(32)}`,
  };
  const read = readAer1(broken);
  assert.equal(read.ok, false);
});