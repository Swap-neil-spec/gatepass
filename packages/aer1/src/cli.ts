import { readFileSync, writeFileSync } from "node:fs";
import { decisionToAer1, isAer1Receipt, readAer1 } from "./bridge.js";

export function run(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command === "export") return exportCommand(rest);
  if (command === "verify") return verifyCommand(rest);
  usage();
  return 2;
}

function exportCommand(argv: string[]): number {
  const parsed = flags(argv);
  const recordPath = parsed.positionals[0];
  const out = parsed.flags.get("--out");
  if (!recordPath || !out || parsed.positionals.length !== 1) {
    usage();
    return 2;
  }
  try {
    const inputs = parsed.flags.get("--inputs");
    const source = parsed.flags.get("--source");
    const receipt = decisionToAer1(readJson(recordPath), {
      inputs: inputs ? readJson(inputs) : undefined,
      source: source === "stripe.treasury.fixture" ? source : "gatepass",
    });
    writeFileSync(out, `${JSON.stringify(receipt, null, 2)}\n`);
    process.stdout.write(`AER-1 receipt ${receipt.id}. Observed, not executed. id_verdict matched against the exported id. Sample key.\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "aer1_invalid"}\n`);
    return 1;
  }
}

function verifyCommand(argv: string[]): number {
  const parsed = flags(argv);
  const file = parsed.positionals[0];
  if (!file || parsed.positionals.length !== 1) {
    usage();
    return 2;
  }
  let raw = "";
  let parsedJson: unknown;
  try {
    raw = readFileSync(file, "utf8");
    parsedJson = JSON.parse(raw) as unknown;
  } catch {
    process.stdout.write("Invalid. The file is not JSON. Facts withheld.\n");
    return 1;
  }
  if (!isAer1Receipt(parsedJson)) {
    process.stdout.write("Invalid. Not an AER-1 receipt. Facts withheld.\n");
    return 1;
  }
  const read = readAer1(parsedJson, {
    raw,
    expectedId: parsed.flags.get("--expected-id"),
    requireActive: argv.includes("--require-active"),
  });
  return report(read);
}

export function report(read: ReturnType<typeof readAer1>): number {
  if (read.errors.includes("same_party")) {
    process.stdout.write("Rejected. same_party. The requester and the approver are the same party.\n");
    return 1;
  }
  if (!read.ok) {
    process.stdout.write(`Invalid. ${read.errors.join(", ") || read.reason}. Facts withheld.\n`);
    return 1;
  }
  const legacy = read.legacy ? " Legacy acceptance. Not a plain pass under schema 0.4." : "";
  const decision = read.decision?.record
    ? ` Decision ${read.decision.record.id}. Revoke status ${read.decision.record.revokeStatus}.`
    : " No GatePass decision record in the canonical bytes.";
  process.stdout.write(
    `Verified. AER-1 ${read.structural}. id_verdict ${read.idVerdict}.${legacy}${decision} Sample key.\n`,
  );
  return 0;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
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
    "Usage: aer1 export <decision.json> --out <receipt.json> [--inputs <args.json>] [--source stripe.treasury.fixture]\n" +
      "       aer1 verify <receipt.json> [--expected-id <uuid>] [--require-active]\n",
  );
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli.ts") || entry.endsWith("cli.js")) {
  process.exit(run(process.argv.slice(2)));
}
