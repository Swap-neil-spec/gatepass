import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Revocation } from "@gatepass/kit";
import { currencyConversion, NOW, outboundPayment, outboundTransfer, payout } from "./samples.js";
import {
  readMandate,
  revokeTreasuryCall,
  runTreasuryCall,
  sampleMandate,
  type ExactArgPermit,
  type TreasuryCall,
} from "./treasury.js";

export function run(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command === "demo") return demo(rest);
  if (command === "call") return call(rest);
  usage();
  return 2;
}

function demo(argv: string[]): number {
  const out = flag(argv, "--out");
  if (!out) {
    usage();
    return 2;
  }
  mkdirSync(out, { recursive: true });
  const mandate = sampleMandate();
  writeFileSync(join(out, "mandate.json"), json(mandate));
  const recorded = [outboundTransfer, payout, outboundPayment, currencyConversion].map((item) => {
    const result = runTreasuryCall({ mandate, call: item, now: NOW });
    if (result.status !== "recorded" || !result.record || !result.exact || !result.check?.ok) {
      throw new Error(result.reason);
    }
    writeFileSync(join(out, `${item.tool}.json`), json(result.record));
    writeFileSync(join(out, `${item.tool}.permit.json`), json(result.exact));
    writeFileSync(join(out, `${item.tool}.args.json`), json({ caseRef: item.caseRef, request: item.request }));
    return result;
  });
  const first = recorded[0];
  if (!first?.exact || !first.record) throw new Error("missing_record");
  const drifted = runTreasuryCall({
    mandate,
    call: { ...outboundTransfer, request: { ...outboundTransfer.request, amount: 5001 } },
    now: NOW,
    exact: first.exact,
  });
  if (drifted.status !== "denied" || drifted.reason !== "amount_drift" || !drifted.record) {
    throw new Error(drifted.reason);
  }
  writeFileSync(join(out, "amount-drift.json"), json(drifted.record));
  const revoked = revokeTreasuryCall({ mandate, exact: first.exact, prior: first.record, at: "2026-11-23T16:05:00.000Z" });
  writeFileSync(join(out, "revoked.json"), json(revoked.record));
  writeFileSync(join(out, "chain.json"), json([first.record, revoked.record]));
  const after = runTreasuryCall({
    mandate,
    call: outboundTransfer,
    now: "2026-11-23T16:06:00.000Z",
    exact: first.exact,
    revocations: [revoked.revocation],
    prev: revoked.record,
  });
  if (after.reason !== "permit_revoked" || !after.record) throw new Error(after.reason);
  writeFileSync(join(out, "after-revoke.json"), json(after.record));
  process.stdout.write(
    `Recorded 4 fixture calls. Amount drift rejected. Revocation appended. sent_to_stripe false. Sample key.\n` +
      `gatepass verify ${join(out, "outbound_transfer.json")}\n` +
      `gatepass verify ${join(out, "revoked.json")} --require-active\n`,
  );
  return 0;
}

function call(argv: string[]): number {
  const parsed = flags(argv);
  const tool = parsed.positionals[0];
  const requestPath = parsed.flags.get("--request");
  const mandatePath = parsed.flags.get("--mandate");
  const out = parsed.flags.get("--out");
  if (!tool || !requestPath || !mandatePath || !out || parsed.positionals.length !== 1) {
    usage();
    return 2;
  }
  try {
    const mandate = readMandate(readJson(mandatePath));
    const request = readJson(requestPath) as Record<string, unknown>;
    const caseRef = parsed.flags.get("--case") ?? "TRSY-CALL-1";
    const exactPath = parsed.flags.get("--exact");
    const exact = exactPath ? (readJson(exactPath) as ExactArgPermit) : null;
    const revocationsPath = parsed.flags.get("--revocations");
    const revocations = revocationsPath ? (readJson(revocationsPath) as Revocation[]) : undefined;
    const result = runTreasuryCall({
      mandate,
      call: { tool: tool as TreasuryCall["tool"], caseRef, request },
      now: parsed.flags.get("--now") ?? NOW,
      exact,
      revocations,
    });
    if (!result.record) {
      process.stderr.write(`${result.reason}\n`);
      return 1;
    }
    writeFileSync(out, json(result.record));
    if (result.exact) writeFileSync(`${out}.permit.json`, json(result.exact));
    process.stdout.write(`${result.status}. ${result.reason}. ${result.record.id}. Sample key.\n`);
    return result.status === "recorded" && result.check?.ok ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "treasury_invalid"}\n`);
    return 1;
  }
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function flag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  const value = index >= 0 ? argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}

function flags(argv: string[]): { positionals: string[]; flags: Map<string, string> } {
  const positionals: string[] = [];
  const named = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i] ?? "";
    if (!item.startsWith("--")) {
      positionals.push(item);
      continue;
    }
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      positionals.push(item);
      continue;
    }
    named.set(item, value);
    i += 1;
  }
  return { positionals, flags: named };
}

function usage(): void {
  process.stderr.write(
    "Usage: treasury demo --out <dir>\n" +
      "       treasury call <tool> --request <body.json> --mandate <mandate.json> --out <record.json> [--exact <permit.json>] [--now <iso>] [--case <REF>]\n",
  );
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli.ts") || entry.endsWith("cli.js")) {
  process.exit(run(process.argv.slice(2)));
}
