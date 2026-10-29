import { readFileSync } from "node:fs";
import { verifyRecord } from "./verify.js";

export function run(argv: string[]): number {
  const file = argv.find((item) => !item.startsWith("--"));
  const argsFlag = flag(argv, "--args");
  if (!file) {
    process.stderr.write("Usage: gatepass-verifier <record.json> [--args <args.json>]\n");
    return 2;
  }
  let record: unknown;
  let args: Record<string, unknown> | undefined;
  try {
    record = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (argsFlag) args = JSON.parse(readFileSync(argsFlag, "utf8")) as Record<string, unknown>;
  } catch {
    process.stdout.write("Tampered. The file is not JSON.\n");
    return 1;
  }
  const result = verifyRecord(record, { args });
  const id = result.id ?? "record";
  if (result.status === "Valid") {
    process.stdout.write(`Valid. ${id}.\n`);
    return 0;
  }
  if (result.status === "Rejected") {
    process.stdout.write(`Rejected. ${id}. same_party. The requester and the approver are the same party.\n`);
    return 1;
  }
  if (result.status === "Revoked") {
    process.stdout.write(`Revoked. ${id}. The signature matches. This authority no longer stands.\n`);
    return 1;
  }
  process.stdout.write(`Tampered. ${result.errors.join(", ") || "rejected"}.\n`);
  return 1;
}

function flag(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  const value = index >= 0 ? argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli.ts") || entry.endsWith("cli.js")) {
  process.exit(run(process.argv.slice(2)));
}
