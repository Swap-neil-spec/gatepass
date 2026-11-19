import { readFileSync, writeFileSync } from "node:fs";
import { closureForPermit, decisionToPermit, type PermitShape } from "./map.js";
import { compareProfiles } from "./profiles.js";

export function run(argv: string[]): number {
  const [command, ...rest] = argv;
  if (command === "attenuate") return attenuateCommand(rest);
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
  let permit;
  try {
    const parentPath = parsed.flags.get("--parent");
    const parent = parentPath ? (readJson(parentPath) as PermitShape) : undefined;
    permit = decisionToPermit(readJson(recordPath), parent ? { parent } : {});
  } catch (error) {
    const message = error instanceof Error ? error.message : "permit_invalid";
    process.stderr.write(`${message}\n`);
    return 1;
  }
  writeFileSync(out, `${JSON.stringify(permit, null, 2)}\n`);
  const closurePath = parsed.flags.get("--closure");
  if (closurePath) {
    try {
      const closure = closureForPermit(permit);
      writeFileSync(closurePath, `${JSON.stringify(closure, null, 2)}\n`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "closure_not_applicable";
      process.stderr.write(`${message}\n`);
      return 1;
    }
  }
  process.stdout.write(
    `Experimental map to draft-munoz-scitt-permit-profile-01. Not an RFC. decision ${permit.decision}.\n`,
  );
  return 0;
}

function attenuateCommand(argv: string[]): number {
  const parsed = flags(argv);
  const childPath = parsed.positionals[0];
  const parentPath = parsed.flags.get("--parent");
  if (!childPath || !parentPath || parsed.positionals.length !== 1) {
    usage();
    return 2;
  }
  let verdicts;
  try {
    const ancestors = parsed.ancestors.map((path) => readJson(path));
    verdicts = compareProfiles(readJson(childPath), readJson(parentPath), ancestors);
  } catch (error) {
    const message = error instanceof Error ? error.message : "permit_invalid";
    process.stderr.write(`${message}\n`);
    return 1;
  }
  process.stdout.write(
    "Experimental map to draft-munoz-scitt-permit-profile-01. Not an RFC.\n" +
      "Experimental independent comparator for draft-hulea-wimse-agent-mandate-01, draft-nelson-agent-delegation-receipts-11, and draft-hamr-oauth-agent-delegation-04 semantics.\n",
  );
  for (const verdict of verdicts) {
    const codes = verdict.errors.length > 0 ? ` ${verdict.errors.join(" ")}` : "";
    process.stdout.write(`${verdict.profile} attenuated ${verdict.attenuated}.${codes}\n`);
  }
  return 0;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function flags(argv: string[]): { positionals: string[]; flags: Map<string, string>; ancestors: string[] } {
  const positionals: string[] = [];
  const named = new Map<string, string>();
  const ancestors: string[] = [];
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
    if (item === "--ancestor") ancestors.push(value);
    else named.set(item, value);
    i += 1;
  }
  return { positionals, flags: named, ancestors };
}

function usage(): void {
  process.stderr.write(
    "Usage: gatepass-keel map <decision.json> --out <permit.json> [--closure <closure.json>] [--parent <mandate.json>]\n" +
      "       gatepass-keel attenuate <child.json> --parent <mandate.json> [--ancestor <permit.json> ...]\n",
  );
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("cli.ts") || entry.endsWith("cli.js")) {
  process.exit(run(process.argv.slice(2)));
}
