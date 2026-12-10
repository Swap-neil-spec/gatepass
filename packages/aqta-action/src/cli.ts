import { readFileSync, writeFileSync } from "node:fs";
import { decisionToAction } from "./action.js";

export function run(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command !== "map") {
    usage();
    return 2;
  }
  const parsed = flags(rest);
  const recordPath = parsed.positionals[0];
  const out = parsed.flags.get("--out");
  if (!recordPath || !out || parsed.positionals.length !== 1) {
    usage();
    return 2;
  }
  let action;
  try {
    action = decisionToAction(readJson(recordPath), { sessionId: parsed.flags.get("--session") });
  } catch (error) {
    const message = error instanceof Error ? error.message : "action_invalid";
    process.stderr.write(`${message}\n`);
    return 1;
  }
  writeFileSync(out, `${JSON.stringify(action, null, 2)}\n`);
  process.stdout.write(`Experimental. ACTION-v1 shape. Sample key. Not Aqta. outcome ${action.outcome}.\n`);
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
  process.stderr.write("Usage: gatepass-aqta map <decision.json> --out <action.json> [--session <id>]\n");
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli.ts") || entry.endsWith("cli.js")) {
  process.exit(run(process.argv.slice(2)));
}
