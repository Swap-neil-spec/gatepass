import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  McpServer,
  createMcpHandler,
  fromJsonSchema,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import * as z from "zod";
import { canonicalArgs, readStrictJsonRequest } from "@gatepass/receipt";
import { authorizeCall, RECEIPT_META } from "./authorize.js";
import { ruleFor, type Policy } from "./policy.js";

export interface UpstreamTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
}

export interface Upstream {
  listTools(): Promise<UpstreamTool[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
}

export interface GuardOptions {
  policy: Policy;
  upstream: Upstream;
  revokedPayloads?: readonly string[];
}

export function createGuard(options: GuardOptions) {
  const spent = new Set<string>();
  const handler = createMcpHandler(() => buildGuardServer(options, spent));
  return {
    fetch: async (request: Request) => {
      const checked = await readStrictJsonRequest(request);
      if (checked.error) return checked.error;
      return handler.fetch(checked.request);
    },
    spent,
    server: () => buildGuardServer(options, spent),
  };
}

export async function buildGuardServer(options: GuardOptions, spent = new Set<string>()): Promise<McpServer> {
  const revoked = options.revokedPayloads ?? [];
  let tools: UpstreamTool[];
  try {
    tools = await options.upstream.listTools();
  } catch {
    throw new Error("upstream_unavailable");
  }
  const server = new McpServer(
      { name: "gatepass-guard", version: "0.1.0" },
      {
        instructions: "GatePass Guard sits in front of another MCP server. A tool that can change something is not forwarded until the call carries a valid exact-action Decision Record in _meta under com.usegatepass/receipt.",
      },
    );
    for (const tool of tools) {
      const rule = ruleFor(options.policy, tool);
      const destructive = rule === "approve" || tool.annotations?.destructiveHint === true;
      server.registerTool(
        tool.name,
        {
          title: tool.title ?? tool.annotations?.title ?? tool.name,
          description: tool.description ?? tool.name,
          inputSchema: schemaFor(tool.inputSchema),
          annotations: {
            title: tool.annotations?.title ?? tool.title ?? tool.name,
            readOnlyHint: rule === "allow" && tool.annotations?.readOnlyHint === true,
            destructiveHint: destructive,
            idempotentHint: tool.annotations?.idempotentHint ?? false,
            openWorldHint: tool.annotations?.openWorldHint ?? true,
          },
        },
        async (args, ctx) => {
          let callArgs: Record<string, unknown>;
          try {
            callArgs = canonicalArgs(args ?? {});
          } catch {
            return {
              isError: true,
              content: [{ type: "text" as const, text: "The arguments could not be canonicalized. The tool was not called." }],
              structuredContent: { status: "blocked", reason: "arguments" },
            };
          }
          if (rule === "approve") {
            const decision = authorizeCall({
              tool: tool.name,
              args: callArgs,
              meta: ctx.mcpReq._meta as Record<string, unknown> | undefined,
              revokedPayloads: revoked,
              spent,
            });
            if (!decision.ok || !decision.payloadHash) {
              return {
                isError: true,
                content: [{ type: "text" as const, text: blockMessage(decision.reason) }],
                structuredContent: { status: "blocked", reason: decision.reason },
              };
            }
            let result: CallToolResult;
            try {
              result = await options.upstream.callTool(tool.name, callArgs);
            } catch {
              return {
                isError: true,
                content: [{ type: "text" as const, text: "The upstream tool failed. The receipt was not spent." }],
                structuredContent: { status: "blocked", reason: "upstream" },
              };
            }
            if (!result.isError) spent.add(decision.payloadHash);
            return result;
          }
          try {
            return await options.upstream.callTool(tool.name, callArgs);
          } catch {
            return {
              isError: true,
              content: [{ type: "text" as const, text: "The upstream tool failed." }],
              structuredContent: { status: "blocked", reason: "upstream" },
            };
          }
        },
      );
    }
    return server;
}

export function mcpUpstream(fetchImpl: (url: string | URL, init?: RequestInit) => Promise<Response>, url = "http://127.0.0.1/upstream"): Upstream {
  let client: Client | null = null;
  const connect = async () => {
    if (client) return client;
    const next = new Client({ name: "gatepass-guard", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
    await next.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: fetchImpl }));
    client = next;
    return next;
  };
  return {
    async listTools() {
      const live = await connect();
      const listed = await live.listTools();
      return listed.tools.map((tool) => ({
        name: tool.name,
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema as Record<string, unknown> | undefined,
        annotations: tool.annotations,
      }));
    },
    async callTool(name, args) {
      const live = await connect();
      return live.callTool({ name, arguments: args });
    },
  };
}

function schemaFor(schema: Record<string, unknown> | undefined) {
  if (!schema) return z.object({}).passthrough();
  try {
    return fromJsonSchema(schema);
  } catch {
    return z.object({}).passthrough();
  }
}

function blockMessage(reason: string): string {
  if (reason === "receipt_required") {
    return `This tool needs a valid exact-action receipt. Put it in _meta.${RECEIPT_META}. The tool was not called.`;
  }
  return `The receipt was not accepted (${reason}). The tool was not called.`;
}
