import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { adaptAapApproval } from "./adapt.js";

const require = createRequire(import.meta.url);
const defaultPolicy = require("@gatepass/kit/policy/tier.json") as unknown;

export function run(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command !== "record") {
    usage();
    return 2;
  }
  const parsed = flags(rest);
  const requestPath = parsed.positionals[0];
  const mandatePath = parsed.flags.get("--mandate");
  const out = parsed.flags.get("--out");
  if (!requestPath || !mandatePath || !out || parsed.positionals.length !== 1) {
    usage();
    return 2;
  }
  const policyPath = parsed.flags.get("--policy");
  let result;
  try {
    const policy = policyPath ? readJson(policyPath) : defaultPolicy;
    result = adaptAapApproval({
      request: readJson(requestPath),
      mandate: readJson(mandatePath),
      policy,
      now: parsed.flags.get("--now"),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "aap_invalid";
    process.stderr.write(`${message}\n`);
    return 1;
  }
  writeFileSync(out, `${JSON.stringify(result.record, null, 2)}\n`);
  process.stderr.write(`Wrote ${out}\n`);
  const record = result.record;
  if (result.check.errors.includes("same_party")) {
    process.stdout.write(
      `Rejected. ${record.id}. same_party. The requester and the approver are the same party. This record is not valid.\n`,
    );
    return 1;
  }
  if (!result.check.ok) {
    process.stdout.write(`Invalid. ${result.check.errors.join(", ") || "rejected"}. Facts withheld.\n`);
    return 1;
  }
  process.stdout.write(
    `Verified. ${record.id}. Case ${record.caseRef}. Tool ${record.tool}. Requester ${record.agentId}. Approver ${record.approverId}. Synthetic sample key.\n`,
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
    "Usage: gatepass-aap record <request.json> --mandate <mandate.json> --out <record.json> [--policy <policy.json>] [--now <iso>]\n",
  );
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli.ts") || entry.endsWith("cli.js")) {
  process.exit(run(process.argv.slice(2)));
}
