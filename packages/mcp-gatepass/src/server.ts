import { parseJsonStrict, type Gateway } from "@gatepass/kit";
import { handleTasksGet, handleToolsCall } from "./sep2643.js";
import { ACTIONABLE_DENIALS_EXTENSION, TOOL_APPROVAL_EXTENSION } from "./sep2848.js";
import { callDemoTool, createDemoSession, toolList } from "./session.js";

type Rpc = { jsonrpc?: string; id?: unknown; method?: string; params?: unknown };

export async function dispatch(message: unknown, gateway: Gateway): Promise<Record<string, unknown> | null> {
  if (!message || typeof message !== "object") return null;
  const rpc = message as Rpc;
  if (rpc.method === "notifications/initialized") return null;
  const id = rpc.id ?? null;
  if (rpc.method === "initialize") {
    return ok(id, {
      protocolVersion: "2024-11-05",
      capabilities: {
        tools: {},
        extensions: {
          "io.modelcontextprotocol/structured-authorization-denials": {},
          [ACTIONABLE_DENIALS_EXTENSION]: {},
          "io.modelcontextprotocol/tasks": {},
          [TOOL_APPROVAL_EXTENSION]: {},
        },
      },
      serverInfo: { name: "gatepass", version: "0.1.0" },
    });
  }
  if (rpc.method === "tools/list") return ok(id, { tools: toolList() });
  if (rpc.method === "tasks/get") return handleTasksGet(gateway, id, rpc.params);
  if (rpc.method === "tools/call") {
    const params = rpc.params;
    if (!params || typeof params !== "object") return fail(id, -32602, "invalid_params");
    const name = (params as { name?: unknown }).name;
    const args = (params as { arguments?: unknown }).arguments;
    if (typeof name !== "string" || !args || typeof args !== "object" || Array.isArray(args)) {
      return fail(id, -32602, "invalid_params");
    }
    const shaped = await handleToolsCall(gateway, id, name, args as Record<string, unknown>, params);
    if (shaped) return shaped;
    const called = await callDemoTool(gateway, name, args as Record<string, unknown>);
    return ok(id, { content: [{ type: "text", text: called.text }], isError: called.isError });
  }
  return fail(id, -32601, "method_not_found");
}

export function frame(message: Record<string, unknown>): string {
  const body = JSON.stringify(message);
  return `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`;
}

export function takeFrame(buffer: Buffer): { message: unknown; rest: Buffer } | null {
  const headerEnd = buffer.indexOf("\r\n\r\n");
  if (headerEnd === -1) {
    const newline = buffer.indexOf("\n");
    if (newline === -1) return null;
    const line = buffer.subarray(0, newline).toString("utf8").trim();
    if (!line) return { message: null, rest: Buffer.from(buffer.subarray(newline + 1)) };
    return { message: parseJsonStrict(line) as unknown, rest: Buffer.from(buffer.subarray(newline + 1)) };
  }
  const match = /Content-Length:\s*(\d+)/i.exec(buffer.subarray(0, headerEnd).toString("utf8"));
  if (!match) return null;
  const length = Number(match[1]);
  const start = headerEnd + 4;
  if (buffer.length < start + length) return null;
  const body = buffer.subarray(start, start + length).toString("utf8");
  return { message: parseJsonStrict(body) as unknown, rest: Buffer.from(buffer.subarray(start + length)) };
}

function ok(id: unknown, result: Record<string, unknown>): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function fail(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("server.ts") || entry.endsWith("server.js")) {
  const gateway = createDemoSession();
  let pending: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  process.stderr.write("GatePass MCP stub on stdin. Synthetic desk only. Demo keys.\n");
  process.stdin.on("data", (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    for (;;) {
      let next: { message: unknown; rest: Buffer } | null;
      try {
        next = takeFrame(pending);
      } catch {
        process.stderr.write("Ignored a frame that was not JSON.\n");
        pending = Buffer.alloc(0);
        break;
      }
      if (!next) break;
      pending = next.rest;
      if (next.message === null) continue;
      void dispatch(next.message, gateway).then((response) => {
        if (response) process.stdout.write(frame(response));
      });
    }
  });
}
