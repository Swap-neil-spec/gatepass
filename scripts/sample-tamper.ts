import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProxyGate } from "../packages/mcp-proxy/src/gate.ts";

const NOW = "2026-11-09T15:00:00.000Z";
const approvedArgs = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
const swappedArgs = { orderRef: "ORD-1001", amount: "99.00", currency: "USD" };

const gate = createProxyGate({ sample: true, listen: false, clock: () => NOW });
const waiting = gate.review({ tool: "issue_refund", args: approvedArgs, now: NOW });
const pending = gate.listPending(gate.sessionSecret())?.[0];
if (!pending) fail("The sample call did not wait for approval.");
const submitted = gate.submit(gate.sessionSecret(), {
  id: pending.id,
  nonce: pending.nonce,
  decision: "approve",
  method: "sample",
});
if (!submitted.ok) fail(submitted.message);
const swapped = gate.review({ tool: "issue_refund", args: swappedArgs, now: NOW });
if (swapped.status !== "denied" || swapped.forwardArgs !== null) fail(swapped.message);
const approved = gate.review({ tool: "issue_refund", args: approvedArgs, now: NOW });
if (approved.status !== "approved" || !approved.record) fail(approved.message);

const dir = mkdtempSync(join(tmpdir(), "gatepass-clip-"));
const recordPath = join(dir, "record.json");
const argsPath = join(dir, "swapped.json");
writeFileSync(recordPath, `${JSON.stringify(approved.record, null, 2)}\n`);
writeFileSync(argsPath, `${JSON.stringify(swappedArgs, null, 2)}\n`);
const verified = spawnSync(
  process.execPath,
  ["--import", "tsx", "packages/cli/src/main.ts", "verify", recordPath, "--args", argsPath],
  { encoding: "utf8" },
);

process.stdout.write("$ gatepass review issue_refund --amount 12.50 --order ORD-1001\n");
process.stdout.write(`${firstLine(waiting.message)}\n\n`);
process.stdout.write("$ gatepass approve\n");
process.stdout.write("Approved. Call the tool again with the same arguments.\n\n");
process.stdout.write("$ gatepass review issue_refund --amount 99.00 --order ORD-1001\n");
process.stdout.write(`${firstLine(swapped.message)}\n\n`);
process.stdout.write("$ gatepass review issue_refund --amount 12.50 --order ORD-1001\n");
process.stdout.write(`${firstLine(approved.message)}\n\n`);
process.stdout.write("$ gatepass-verify verify record.json --args swapped.json\n");
process.stdout.write(verified.stdout);
if (verified.status !== 1 || !verified.stdout.includes("Tampered")) {
  process.stderr.write(verified.stderr);
  fail("The verifier did not print Tampered.");
}

function firstLine(text: string): string {
  return text.split("\n")[0] ?? text;
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
