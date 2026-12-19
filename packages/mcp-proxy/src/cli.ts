import { readFileSync } from "node:fs";
import { parseJsonStrict } from "@gatepass/receipt";
import { homedir } from "node:os";
import { basename, join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { createBuiltinAdapter, runConformance } from "./conformance.js";
import { exportEvidence } from "./evidence.js";
import { createProxyGate, formatLog } from "./gate.js";
import { encodeFrame, takeFrame } from "./frames.js";
import { DEFAULT_RISKY_TOOLS, PACKAGE_NAME } from "./names.js";
import { attachToolList, handleClientMessage, spawnMcpProcess, syncToolList } from "./proxy.js";
import { configText } from "./snippet.js";
import { toolNameOk } from "./policy.js";
import { quickstartText } from "./quickstart.js";

const NEXT_HELP = "npx gatepass-mcp --help";
const NEXT_PROXY = "npx gatepass-mcp -- node your-mcp-server.js";
const NEXT_HOLD = "npx gatepass-mcp hold record.json";
const NEXT_CONFIG = "npx gatepass-mcp config";

export async function runCli(argv: string[]): Promise<number> {
  const parsed = parseLaunch(argv);
  if (parsed.mode === "help") {
    process.stderr.write(`${parsed.error ? `${parsed.error}\n` : ""}${usage()}\n`);
    return parsed.ok ? 0 : 2;
  }
  if (parsed.mode === "config") {
    process.stdout.write(configText());
    return 0;
  }
  if (parsed.mode === "hold") {
    return holdFile(parsed.file);
  }
  if (parsed.mode === "quickstart") {
    const run = quickstartText();
    process.stdout.write(run.text);
    return run.ok ? 0 : 1;
  }
  if (parsed.mode === "evidence") return writeEvidence(parsed);
  if (parsed.mode === "conformance") return runConformanceCommand(parsed.adapter);
  let upstream;
  try {
    upstream = spawnMcpProcess(parsed.command, parsed.args);
  } catch (cause) {
    const text = cause instanceof Error ? cause.message : "The server command was refused.";
    process.stderr.write(text.includes("Next:") ? `${text}\n` : `${text}\nNext: ${NEXT_PROXY}\n`);
    return 1;
  }
  const gate = createProxyGate({
    riskyTools: parsed.risky,
    quietTools: parsed.quiet,
    defaultDeny: parsed.defaultDeny,
    noDefaultDeny: parsed.noDefaultDeny,
    passkeyOnly: parsed.passkeyOnly,
    policyPath: parsed.policy ?? undefined,
    listen: true,
    openBrowser: process.stderr.isTTY === true,
    keyDir: process.env.GATEPASS_HOME,
  });
  try {
    await gate.ready;
  } catch {
    process.stderr.write("The approval page could not start on this computer.\nNext: npx gatepass-mcp --help\n");
    upstream.close();
    return 1;
  }
  const policy = gate.policyStatus();
  if (!policy.ok) {
    process.stderr.write(`${policy.errors.join(" ")}\nMoney, destructive, and unclassified calls wait for a person. Thresholds and budgets are off.\n`);
  } else if (policy.errors.length > 0) {
    process.stderr.write(`${policy.errors.join(" ")}\n`);
  }
  const log = (line: string) => process.stderr.write(`${line}\n`);
  const keyPath = gate.keyPath();
  if (keyPath && !parsed.passkeyOnly) process.stderr.write(`Approval key: ${keyPath}\n`);
  if (parsed.passkeyOnly) process.stderr.write("Passkey only. The key file cannot approve.\n");
  attachToolList(upstream, gate, log, (message) => process.stdout.write(encodeFrame(message)));
  try {
    await syncToolList(gate, upstream, log);
  } catch {
    gate.armDefaultDeny();
    process.stderr.write("The tool list could not be read. Every tool waits for a person.\n");
  }
  let buffer: Buffer = Buffer.alloc(0);
  let pendingFrames = 0;
  let releaseDrain = () => {};
  let drain = Promise.resolve();
  const stdin = process.stdin;
  const onData = (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      let next: { message: unknown; rest: Buffer } | null;
      try {
        next = takeFrame(buffer);
      } catch (cause) {
        const text = cause instanceof Error ? cause.message : "Ignored a frame that was not JSON.";
        process.stderr.write(`${text}\nNext: ${NEXT_HELP}\n`);
        buffer = Buffer.alloc(0);
        break;
      }
      if (!next) break;
      buffer = next.rest;
      if (next.message === null) continue;
      const message = next.message;
      pendingFrames += 1;
      if (pendingFrames === 1) drain = new Promise((resolve) => {
        releaseDrain = resolve;
      });
      void handleClientMessage(message, gate, upstream, () => new Date().toISOString())
        .then((response) => {
          if (response) process.stdout.write(encodeFrame(response));
        })
        .catch(() => {
          const text = "The proxy could not handle that frame. The tool was not run.";
          process.stderr.write(`${text}\nNext: ${NEXT_HELP}\n`);
          const id = message && typeof message === "object" ? (message as { id?: unknown }).id ?? null : null;
          process.stdout.write(encodeFrame({ jsonrpc: "2.0", id, error: { code: -32000, message: text } }));
        })
        .finally(() => {
          pendingFrames -= 1;
          if (pendingFrames === 0) releaseDrain();
        });
    }
  };
  stdin.on("data", onData);
  const stdinDone = new Promise<void>((resolve) => {
    stdin.on("end", () => resolve());
    stdin.on("close", () => resolve());
    if (stdin.readableEnded) resolve();
  });
  if (stdin.isTTY) {
    await Promise.race([stdinDone, upstream.stopped]);
  } else {
    await stdinDone;
  }
  if (pendingFrames > 0) await drain;
  upstream.close();
  gate.close();
  return upstream.error ? 1 : 0;
}

function holdFile(file: string): number {
  let parsed: unknown;
  try {
    parsed = parseJsonStrict(readFileSync(file, "utf8")) as unknown;
  } catch {
    process.stderr.write(`Hold could not read ${file} as JSON. The record was not changed.\nNext: ${NEXT_HOLD}\n`);
    return 1;
  }
  const gate = createProxyGate();
  const held = gate.hold(parsed, new Date().toISOString());
  process.stderr.write(`${formatLog(held)}\n`);
  if (!held.ok || !held.record) {
    process.stderr.write(`Next: npx gatepass-mcp\n`);
    return 1;
  }
  process.stdout.write(`${JSON.stringify(held.record, null, 2)}\n`);
  return 0;
}

function usage(): string {
  return [
    `${PACKAGE_NAME} signs a record when a person approves a tool call.`,
    "One command, with no flags, runs a Sample refund on this computer. Nothing is sent.",
    "",
    "Usage:",
    "  npx gatepass-mcp",
    "  npx gatepass-mcp config",
    "  npx gatepass-mcp hold record.json",
    "  npx gatepass-mcp -- node your-mcp-server.js",
    "  npx gatepass-mcp --risky send_wire,issue_refund -- node your-mcp-server.js",
    "  npx gatepass-mcp --default-deny --quiet read_balance -- node your-mcp-server.js",
    "  npx gatepass-mcp --no-default-deny -- node your-mcp-server.js",
    "  npx gatepass-mcp --passkey-only -- node your-mcp-server.js",
    "  npx gatepass-mcp --policy policy.json -- node your-mcp-server.js",
    "  npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence",
    "  npx gatepass-mcp conformance",
    "",
    "Examples:",
    "  npx gatepass-mcp",
    "  npx gatepass-mcp config",
    "  npx gatepass-mcp -- node server.js",
    "",
    `The npm name ${PACKAGE_NAME} is not published. The package is private.`,
    `Default risky tools: ${DEFAULT_RISKY_TOOLS.join(", ")}.`,
    "A tool is also held when its input schema or its arguments move money.",
    "A read is not held. A GET, a list, a retrieve, or a readOnlyHint is a read.",
    "A generic write is held when its path or body cannot be classified.",
    "A destructive tool is held unless the policy sets destructiveHold to false.",
    "--default-deny asks before every tool that is not a read and is not named in --quiet.",
    "--policy loads thresholds, a rolling budget, and two-person amounts. A bad file fails closed.",
    "A tool the gate has not classified is held. The gate reads the tool list itself at startup and again when that list changes.",
    "--passkey-only accepts a passkey and rejects the key file. Recommended when a tool moves money. The key file stays the default.",
    "Approve on the page printed to this terminal. Do not send the approval on the tool call.",
    "The child process is started with the command and arguments as an array. The shell is not used.",
  ].join("\n");
}

type Launch =
  | { mode: "help"; ok: boolean; error?: string }
  | { mode: "config" }
  | { mode: "hold"; file: string }
  | { mode: "quickstart" }
  | { mode: "evidence"; from: string; to: string; out: string; log: string }
  | { mode: "conformance"; adapter: string | null }
  | { mode: "proxy"; command: string; args: string[]; risky: string[]; quiet: string[]; defaultDeny: boolean; noDefaultDeny: boolean; passkeyOnly: boolean; policy: string | null };

export function parseLaunch(argv: string[]): Launch {
  if (argv.length === 0) return { mode: "quickstart" };
  if (argv[0] === "--help" || argv[0] === "-h" || argv[0] === "help") {
    return argv.length === 1 ? { mode: "help", ok: true } : { mode: "help", ok: false, error: `help does not take extra arguments.\nNext: ${NEXT_HELP}` };
  }
  if (argv[0] === "config") {
    return argv.length === 1 ? { mode: "config" } : { mode: "help", ok: false, error: `config does not take extra arguments.\nNext: ${NEXT_CONFIG}` };
  }
  if (argv[0] === "quickstart") {
    return argv.length === 1 ? { mode: "quickstart" } : { mode: "help", ok: false, error: `quickstart does not take extra arguments.\nNext: npx gatepass-mcp` };
  }
  if (argv[0] === "hold") {
    return argv.length === 2 && argv[1]
      ? { mode: "hold", file: argv[1] }
      : { mode: "help", ok: false, error: `hold needs the path to one record file.\nNext: ${NEXT_HOLD}` };
  }
  if (argv[0] === "evidence") return parseEvidence(argv.slice(1));
  if (argv[0] === "conformance") return parseConformance(argv.slice(1));
  const split = argv.indexOf("--");
  if (split === -1) {
    return { mode: "help", ok: false, error: `Unknown command ${argv[0]}.\nNext: ${NEXT_HELP}` };
  }
  const flags = argv.slice(0, split);
  const command = argv[split + 1];
  if (!command) return { mode: "help", ok: false, error: `No server command followed --.\nNext: ${NEXT_PROXY}` };
  let risky: string[] = [...DEFAULT_RISKY_TOOLS];
  let quiet: string[] = [];
  let defaultDeny = false;
  let noDefaultDeny = false;
  let passkeyOnly = false;
  let policy: string | null = null;
  let sawRisky = false;
  for (let i = 0; i < flags.length; i += 1) {
    const flag = flags[i];
    if (flag === "--default-deny") {
      defaultDeny = true;
      continue;
    }
    if (flag === "--no-default-deny") {
      noDefaultDeny = true;
      continue;
    }
    if (flag === "--passkey-only") {
      passkeyOnly = true;
      continue;
    }
    if (flag === "--policy") {
      const file = flags[i + 1];
      if (!file || file.startsWith("--")) {
        return { mode: "help", ok: false, error: `--policy needs a path to a policy file.\nNext: ${NEXT_HELP}` };
      }
      policy = file;
      i += 1;
      continue;
    }
    if (flag !== "--risky" && flag !== "--quiet") {
      return { mode: "help", ok: false, error: `Unknown flag ${flag}.\nNext: ${NEXT_HELP}` };
    }
    const value = flags[i + 1];
    if (!value || value.startsWith("--")) {
      return { mode: "help", ok: false, error: `${flag} needs a comma-separated list of tool names.\nNext: ${NEXT_HELP}` };
    }
    const names = value.split(",").map((item) => item.trim()).filter((item) => item.length > 0);
    if (names.length === 0 || names.some((name) => !toolNameOk(name))) {
      return {
        mode: "help",
        ok: false,
        error: `A name in ${flag} cannot be recorded. Use letters, digits, and underscores, 2 to 64 characters.\nNext: ${NEXT_HELP}`,
      };
    }
    if (flag === "--risky") {
      risky = names;
      sawRisky = true;
    } else quiet = names;
    i += 1;
  }
  if (defaultDeny && noDefaultDeny) {
    return { mode: "help", ok: false, error: "--default-deny and --no-default-deny cannot be used together.\nNext: npx gatepass-mcp --help" };
  }
  if (defaultDeny && !sawRisky) risky = [];
  return { mode: "proxy", command, args: argv.slice(split + 2), risky, quiet, defaultDeny, noDefaultDeny, passkeyOnly, policy };
}

function parseEvidence(argv: string[]): Launch {
  let from = "";
  let to = "";
  let out = "";
  let log = join(process.env.GATEPASS_HOME && process.env.GATEPASS_HOME.length > 0 ? process.env.GATEPASS_HOME : join(homedir(), ".gatepass"), "records.jsonl");
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if ((flag === "--from" || flag === "--to" || flag === "--out" || flag === "--log") && (!value || value.startsWith("--"))) {
      return { mode: "help", ok: false, error: `${flag} needs a value.\nNext: npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence` };
    }
    if (flag === "--from") from = value ?? "";
    else if (flag === "--to") to = value ?? "";
    else if (flag === "--out") out = value ?? "";
    else if (flag === "--log") log = value ?? "";
    else return { mode: "help", ok: false, error: `Unknown evidence flag ${flag}.\nNext: npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence` };
    i += 1;
  }
  if (!from || !to || !out) {
    return { mode: "help", ok: false, error: "evidence needs --from, --to, and --out.\nNext: npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence" };
  }
  return { mode: "evidence", from, to, out, log };
}

function parseConformance(argv: string[]): Launch {
  if (argv.length === 0) return { mode: "conformance", adapter: null };
  if (argv[0] === "--adapter" && argv[1] && argv.length === 2) return { mode: "conformance", adapter: argv[1] };
  return { mode: "help", ok: false, error: "conformance takes an optional --adapter file.js.\nNext: npx gatepass-mcp conformance" };
}

function writeEvidence(parsed: { from: string; to: string; out: string; log: string }): number {
  const packed = exportEvidence({ logFile: parsed.log, from: parsed.from, to: parsed.to, outDir: parsed.out });
  if (!packed.ok) {
    process.stderr.write(`${packed.message}\nNext: npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence\n`);
    return 1;
  }
  process.stdout.write(`Wrote ${parsed.out}\n${packed.summary.records} records. Policy ${packed.summary.policyVersions.join(", ") || "none"}.\n`);
  return 0;
}

async function runConformanceCommand(adapterPath: string | null): Promise<number> {
  let adapter = createBuiltinAdapter();
  if (adapterPath) {
    try {
      const loaded = (await import(pathToFileURL(adapterPath).href)) as { createAdapter?: () => ConformanceAdapterLike };
      if (!loaded.createAdapter) {
        process.stderr.write("The adapter file must export createAdapter.\nNext: npx gatepass-mcp conformance\n");
        return 1;
      }
      adapter = loaded.createAdapter();
    } catch {
      process.stderr.write(`Could not load ${adapterPath}.\nNext: npx gatepass-mcp conformance\n`);
      return 1;
    }
  }
  const report = await runConformance(adapter);
  process.stdout.write(`${report.lines.join("\n")}\n`);
  return report.ok ? 0 : 1;
}

interface ConformanceAdapterLike {
  reset(home: "fresh" | "same"): Promise<void>;
  setClock(iso: string): void;
  listTools(tools: unknown[]): Promise<void>;
  call(tool: string, args: Record<string, unknown>): Promise<{ forwarded: boolean; text: string; record: Record<string, unknown> | null }>;
  approve(tool: string, args: Record<string, unknown>, choice: "call" | "budget" | "deny", key: "primary" | "secondary"): Promise<{ ok: boolean; message: string }>;
  pendingArgs(tool: string): Promise<Record<string, unknown> | null>;
  submitDigest(tool: string, argsDigest: string): Promise<{ ok: boolean; message: string }>;
  verify(record: unknown, args: Record<string, unknown>): { ok: boolean; errors: string[] };
}

const entry = process.argv[1] ?? "";
const entryName = basename(entry);
if (entry && import.meta.url === pathToFileURL(entry).href && (entryName === "cli.ts" || entryName === "cli.js" || entry.includes(`${sep}cli.`))) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exit(code);
    },
    () => {
      process.stderr.write(`gatepass-mcp failed.\nNext: ${NEXT_HELP}\n`);
      process.exit(1);
    },
  );
}
