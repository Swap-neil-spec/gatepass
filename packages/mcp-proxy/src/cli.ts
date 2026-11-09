import { readFileSync } from "node:fs";
import { createProxyGate, formatNote } from "./gate.js";
import { encodeFrame, takeFrame } from "./frames.js";
import { DEFAULT_RISKY_TOOLS, PACKAGE_NAME } from "./names.js";
import { handleClientMessage, spawnMcpProcess } from "./proxy.js";
import { configText } from "./snippet.js";
import { toolNameOk } from "./policy.js";
import { quickstartText } from "./quickstart.js";

export async function runCli(argv: string[]): Promise<number> {
  const parsed = parseLaunch(argv);
  if (parsed.mode === "help") {
    process.stderr.write(`${usage()}\n`);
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
  const upstream = spawnMcpProcess(parsed.command, parsed.args);
  const gate = createProxyGate({ riskyTools: parsed.risky });
  let buffer: Buffer = Buffer.alloc(0);
  const stdin = process.stdin;
  const onData = (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      let next: { message: unknown; rest: Buffer } | null;
      try {
        next = takeFrame(buffer);
      } catch {
        process.stderr.write("Ignored a frame that was not JSON.\n");
        buffer = Buffer.alloc(0);
        break;
      }
      if (!next) break;
      buffer = next.rest;
      if (next.message === null) continue;
      void handleClientMessage(next.message, gate, upstream, () => new Date().toISOString())
        .then((response) => {
          if (response) process.stdout.write(encodeFrame(response));
        })
        .catch((cause: unknown) => {
          const text = cause instanceof Error ? cause.message : "The proxy could not handle that frame.";
          process.stderr.write(`${text}\n`);
          const id = next.message && typeof next.message === "object" ? (next.message as { id?: unknown }).id ?? null : null;
          process.stdout.write(encodeFrame({ jsonrpc: "2.0", id, error: { code: -32000, message: text } }));
        });
    }
  };
  stdin.on("data", onData);
  await new Promise<void>((resolve) => {
    stdin.on("end", () => resolve());
    stdin.on("close", () => resolve());
    if (stdin.readableEnded) resolve();
  });
  upstream.close();
  return upstream.error ? 1 : 0;
}

function holdFile(file: string): number {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
  } catch {
    process.stderr.write("Hold could not read that file as JSON. The record was not changed.\n");
    return 1;
  }
  const gate = createProxyGate();
  const held = gate.hold(parsed, new Date().toISOString());
  process.stderr.write(`${formatNote(held)}\n`);
  if (!held.ok || !held.record) return 1;
  process.stdout.write(`${JSON.stringify(held.record, null, 2)}\n`);
  return 0;
}

function usage(): string {
  return [
    "Usage:",
    "  gatepass-mcp quickstart",
    "  gatepass-mcp config",
    "  gatepass-mcp hold <record.json>",
    "  gatepass-mcp [--risky tool_a,tool_b] -- <command> [args...]",
    "",
    `The npm name ${PACKAGE_NAME} is not published. The package is private.`,
    `Default risky tools: ${DEFAULT_RISKY_TOOLS.join(", ")}.`,
    "--risky replaces that list. It does not add a detector.",
  ].join("\n");
}

type Launch =
  | { mode: "help"; ok: boolean }
  | { mode: "config" }
  | { mode: "hold"; file: string }
  | { mode: "quickstart" }
  | { mode: "proxy"; command: string; args: string[]; risky: string[] };

export function parseLaunch(argv: string[]): Launch {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") return { mode: "help", ok: argv.length > 0 };
  if (argv[0] === "config") return argv.length === 1 ? { mode: "config" } : { mode: "help", ok: false };
  if (argv[0] === "quickstart") return argv.length === 1 ? { mode: "quickstart" } : { mode: "help", ok: false };
  if (argv[0] === "hold") return argv.length === 2 && argv[1] ? { mode: "hold", file: argv[1] } : { mode: "help", ok: false };
  const split = argv.indexOf("--");
  if (split === -1) return { mode: "help", ok: false };
  const flags = argv.slice(0, split);
  const command = argv[split + 1];
  if (!command) return { mode: "help", ok: false };
  let risky: string[] = [...DEFAULT_RISKY_TOOLS];
  for (let i = 0; i < flags.length; i += 1) {
    const flag = flags[i];
    if (flag !== "--risky") return { mode: "help", ok: false };
    const value = flags[i + 1];
    if (!value || value.startsWith("--")) return { mode: "help", ok: false };
    const names = value.split(",").map((item) => item.trim()).filter((item) => item.length > 0);
    if (names.length === 0 || names.some((name) => !toolNameOk(name))) return { mode: "help", ok: false };
    risky = names;
    i += 1;
  }
  return { mode: "proxy", command, args: argv.slice(split + 2), risky };
}

const ran = process.argv[1] ?? "";
if (ran.endsWith("cli.ts") || ran.endsWith("cli.js")) {
  runCli(process.argv.slice(2)).then(
    (code) => {
      process.exit(code);
    },
    (cause: unknown) => {
      const message = cause instanceof Error ? cause.message : "gatepass-mcp failed";
      process.stderr.write(`${message}\n`);
      process.exit(1);
    },
  );
}
