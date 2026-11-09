import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { formatLog, formatNote, type ProxyGate, type ReviewResult } from "./gate.js";
import { encodeFrame, takeFrame } from "./frames.js";

export interface McpTransport {
  request(message: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): void;
  error: Error | null;
  stopped: Promise<void>;
}

export function spawnMcpProcess(command: string, args: string[]): McpTransport {
  assertSpawnArgv(command, args);
  const child: ChildProcessWithoutNullStreams = spawn(command, args, {
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer: Buffer = Buffer.alloc(0);
  let error: Error | null = null;
  const pending = new Map<string, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();

  const failAll = (cause: Error) => {
    error = cause;
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(cause);
    }
    pending.clear();
  };

  let markStopped = () => {};
  const stopped = new Promise<void>((resolve) => {
    markStopped = resolve;
  });
  child.on("error", (cause) => {
    const missing = (cause as NodeJS.ErrnoException).code === "ENOENT";
    const problem = missing
      ? `Could not start ${command}. That program was not found.`
      : `Could not start ${command}. ${cause.message}`;
    process.stderr.write(`${problem}\nNext: npx gatepass-mcp -- node your-mcp-server.js\n`);
    failAll(cause);
    markStopped();
  });
  child.on("exit", (code) => {
    if (pending.size > 0) failAll(new Error(`The upstream MCP server exited (${code ?? "signal"}).`));
    markStopped();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    process.stderr.write(`[upstream] ${chunk.toString("utf8")}`);
  });
  child.stdout.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      let next: { message: unknown; rest: Buffer } | null;
      try {
        next = takeFrame(buffer);
      } catch (cause) {
        failAll(cause instanceof Error ? cause : new Error("The upstream frame was not JSON."));
        buffer = Buffer.alloc(0);
        break;
      }
      if (!next) break;
      buffer = next.rest;
      if (!next.message || typeof next.message !== "object") continue;
      const message = next.message as Record<string, unknown>;
      const key = idKey(message.id);
      if (!key) continue;
      const waiter = pending.get(key);
      if (!waiter) continue;
      clearTimeout(waiter.timer);
      pending.delete(key);
      waiter.resolve(message);
    }
  });

  return {
    stopped,
    get error() {
      return error;
    },
    request(message) {
      if (error) return Promise.reject(error);
      const key = idKey(message.id);
      child.stdin.write(encodeFrame(message));
      if (!key) return Promise.resolve({ jsonrpc: "2.0" });
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(key);
          reject(new Error("The upstream MCP server did not answer within 30 seconds."));
        }, 30_000);
        pending.set(key, { resolve, reject, timer });
      });
    },
    close() {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    },
  };
}

export async function handleClientMessage(
  message: unknown,
  gate: ProxyGate,
  upstream: McpTransport,
  now: () => string,
  log: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
): Promise<Record<string, unknown> | null> {
  if (!message || typeof message !== "object") return null;
  const rpc = message as { id?: unknown; method?: string; params?: unknown };
  if (typeof rpc.method === "string" && rpc.method.startsWith("notifications/")) {
    await upstream.request(rpc as Record<string, unknown>);
    return null;
  }
  if (rpc.method === "tools/list") {
    const listed = await upstream.request(rpc as Record<string, unknown>);
    return annotateList(listed, gate);
  }
  if (rpc.method !== "tools/call") {
    return upstream.request(rpc as Record<string, unknown>);
  }
  const id = rpc.id ?? null;
  const params = rpc.params;
  if (!params || typeof params !== "object") return fail(id, -32602, "invalid_params");
  const name = (params as { name?: unknown }).name;
  const args = (params as { arguments?: unknown }).arguments;
  if (typeof name !== "string" || !args || typeof args !== "object" || Array.isArray(args)) {
    return fail(id, -32602, "invalid_params");
  }
  const split = splitControl(args as Record<string, unknown>);
  if (!split.ok) return toolError(id, split.message);
  let review: ReviewResult;
  try {
    review = gate.review({
      tool: name,
      args: split.clean,
      now: now(),
      decision: split.decision,
      actionHash: split.actionHash,
      nonce: split.nonce,
    });
  } catch {
    return toolError(id, "The gate could not sign this call. The tool was not run.\nNext: npx gatepass-mcp --help");
  }
  if (review.status !== "approved" || !review.record || !review.forwardArgs) {
    log(formatLog(review));
    return toolResult(id, review, true);
  }
  log(formatLog(review));
  let upstreamResult: Record<string, unknown>;
  try {
    upstreamResult = await upstream.request({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name, arguments: stripForward(review.forwardArgs) },
    });
  } catch (cause) {
    const text = cause instanceof Error ? cause.message : "The upstream MCP server failed.";
    return toolResult(id, review, true, text);
  }
  return attach(upstreamResult, review, id);
}

function annotateList(response: Record<string, unknown>, gate: ProxyGate): Record<string, unknown> {
  const result = response.result;
  if (!result || typeof result !== "object" || Array.isArray(result)) return response;
  const tools = (result as { tools?: unknown }).tools;
  if (!Array.isArray(tools)) return response;
  const next = tools.map((tool) => {
    if (!tool || typeof tool !== "object" || Array.isArray(tool)) return tool;
    const copy = { ...(tool as Record<string, unknown>) };
    const name = copy.name;
    if (typeof name !== "string" || !gate.risky(name)) return copy;
    const note = "GatePass: a person must approve the exact arguments before this tool runs. Call it once to get the action hash, then call it again with the same arguments plus gatepassDecision and gatepassActionHash.";
    copy.description = typeof copy.description === "string" && copy.description.length > 0 ? `${copy.description} ${note}` : note;
    const schema = copy.inputSchema;
    if (schema && typeof schema === "object" && !Array.isArray(schema)) {
      const schemaCopy = { ...(schema as Record<string, unknown>) };
      const properties =
        schemaCopy.properties && typeof schemaCopy.properties === "object" && !Array.isArray(schemaCopy.properties)
          ? { ...(schemaCopy.properties as Record<string, unknown>) }
          : {};
      properties.gatepassDecision = {
        type: "string",
        enum: ["approve", "deny"],
        description: "Set on the second call. approve forwards the call. deny does not.",
      };
      properties.gatepassActionHash = {
        type: "string",
        description: "The action hash from the first call. Approve only matches these arguments.",
      };
      schemaCopy.properties = properties;
      copy.inputSchema = schemaCopy;
    }
    return copy;
  });
  return { ...response, result: { ...(result as Record<string, unknown>), tools: next } };
}

function attach(response: Record<string, unknown>, review: ReviewResult, id: unknown): Record<string, unknown> {
  const note = formatNote(review);
  if (response.error) {
    return toolResult(id, review, true, `Upstream error ${JSON.stringify(response.error)}`);
  }
  const result = response.result;
  if (!result || typeof result !== "object" || Array.isArray(result)) return toolResult(id, review, false);
  const content = Array.isArray((result as { content?: unknown }).content) ? [...((result as { content: unknown[] }).content)] : [];
  content.push({ type: "text", text: note });
  return { ...response, id, result: { ...(result as Record<string, unknown>), content } };
}

function toolResult(id: unknown, review: ReviewResult, isError: boolean, extra?: string): Record<string, unknown> {
  const note = formatNote(review);
  const args = review.argsText ? `Arguments ${review.argsText}` : "";
  const text = [note, args, extra ?? ""].filter((line) => line.length > 0).join("\n");
  return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError } };
}

function toolError(id: unknown, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: message }], isError: true } };
}

const CONTROL = new Set(["gatepassDecision", "gatepassActionHash", "gatepassNonce"]);
const HASH = /^sha256:[0-9a-f]{64}$/;
const NONCE = /^[0-9a-f]{32}$/;

export function splitControl(args: Record<string, unknown>):
  | { ok: true; clean: Record<string, unknown>; decision?: "approve" | "deny"; actionHash?: string; nonce?: string }
  | { ok: false; message: string } {
  for (const key of Object.keys(args)) {
    if (key.startsWith("gatepass") && !CONTROL.has(key)) {
      return { ok: false, message: `Unknown field ${key}. The tool was not run.\nNext: npx gatepass-mcp --help` };
    }
  }
  const decisionRaw = args.gatepassDecision;
  const hashRaw = args.gatepassActionHash;
  const nonceRaw = args.gatepassNonce;
  const any = decisionRaw !== undefined || hashRaw !== undefined || nonceRaw !== undefined;
  if (any) {
    if (decisionRaw !== "approve" && decisionRaw !== "deny") {
      return { ok: false, message: "gatepassDecision must be approve or deny. The tool was not run.\nNext: npx gatepass-mcp --help" };
    }
    if (typeof hashRaw !== "string" || !HASH.test(hashRaw)) {
      return { ok: false, message: "gatepassActionHash must be sha256 and 64 hex characters. The tool was not run.\nNext: npx gatepass-mcp --help" };
    }
    if (typeof nonceRaw !== "string" || !NONCE.test(nonceRaw)) {
      return { ok: false, message: "gatepassNonce must be 32 hex characters from the challenge. The tool was not run.\nNext: npx gatepass-mcp --help" };
    }
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (CONTROL.has(key)) continue;
    clean[key] = value;
  }
  if (!any) return { ok: true, clean };
  return { ok: true, clean, decision: decisionRaw, actionHash: hashRaw, nonce: nonceRaw };
}

function stripForward(args: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (key.startsWith("gatepass")) continue;
    clean[key] = value;
  }
  return clean;
}

export function assertSpawnArgv(command: string, args: readonly string[]): void {
  if (command.length === 0 || command.includes("\0")) {
    throw new Error("The server command is empty.\nNext: npx gatepass-mcp -- node your-mcp-server.js");
  }
  for (const arg of args) {
    if (typeof arg !== "string" || arg.includes("\0")) {
      throw new Error("A server argument is not a plain string.\nNext: npx gatepass-mcp -- node your-mcp-server.js");
    }
  }
}

function fail(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function idKey(id: unknown): string | null {
  if (typeof id === "string" || typeof id === "number") return String(id);
  return null;
}
