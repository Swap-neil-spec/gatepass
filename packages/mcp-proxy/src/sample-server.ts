import { encodeFrame, takeFrame } from "./frames.js";

const SAMPLE_NOTE = "Sample. Nothing was sent.";

export function runSampleTool(name: string, args: Record<string, unknown>): { text: string; isError: boolean } {
  if (name === "issue_refund") {
    return {
      isError: false,
      text: JSON.stringify({
        sample: true,
        sent: false,
        note: `Sample refund. ${SAMPLE_NOTE}`,
        args,
      }),
    };
  }
  if (name === "read_balance") {
    return {
      isError: false,
      text: JSON.stringify({
        sample: true,
        balance: "0.00",
        note: `Sample balance. ${SAMPLE_NOTE}`,
        args,
      }),
    };
  }
  return { isError: true, text: "Unknown sample tool. Nothing was sent." };
}

export function sampleDispatch(message: unknown): Record<string, unknown> | null {
  if (!message || typeof message !== "object") return null;
  const rpc = message as { id?: unknown; method?: string; params?: unknown };
  if (rpc.method === "notifications/initialized") return null;
  const id = rpc.id ?? null;
  if (rpc.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "sample-money", version: "0.0.0" },
      },
    };
  }
  if (rpc.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "read_balance",
            description: "Read a Sample balance. Nothing is sent.",
            inputSchema: {
              type: "object",
              properties: { accountRef: { type: "string" } },
              additionalProperties: false,
            },
          },
          {
            name: "issue_refund",
            description: "Sample refund. Nothing is sent until a person approves the exact arguments.",
            inputSchema: {
              type: "object",
              required: ["orderRef", "amount", "currency"],
              properties: {
                orderRef: { type: "string" },
                amount: { type: "string" },
                currency: { type: "string" },
              },
              additionalProperties: false,
            },
          },
        ],
      },
    };
  }
  if (rpc.method === "tools/call") {
    const params = rpc.params;
    if (!params || typeof params !== "object") return fail(id, -32602, "invalid_params");
    const name = (params as { name?: unknown }).name;
    const args = (params as { arguments?: unknown }).arguments;
    if (typeof name !== "string" || !args || typeof args !== "object" || Array.isArray(args)) {
      return fail(id, -32602, "invalid_params");
    }
    const called = runSampleTool(name, args as Record<string, unknown>);
    return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: called.text }], isError: called.isError } };
  }
  return fail(id, -32601, "method_not_found");
}

function fail(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("sample-server.ts") || entry.endsWith("sample-server.js")) {
  let pending: Buffer = Buffer.alloc(0);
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
      const response = sampleDispatch(next.message);
      if (response) process.stdout.write(encodeFrame(response));
    }
  });
}
