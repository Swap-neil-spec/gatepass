import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  McpServer,
  createMcpHandler,
  fromJsonSchema,
  type CallToolResult,
} from "@modelcontextprotocol/server";
import * as z from "zod";
import { argsHash, canonicalArgs, readStrictJsonRequest } from "@gatepass/receipt";
import { MemoryStore, StoreUnavailableError, type StateStore } from "@gatepass/store";
import { authorizeCall, RECEIPT_META } from "./authorize.js";
import { CircuitBreaker } from "./circuit-breaker.js";
import { ruleFor, type Policy } from "./policy.js";
import { recordDecision, recordKill, recordVerifyMs, withSpan } from "./telemetry.js";

export interface DecisionLog {
  append(line: string): void | Promise<void>;
}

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
  store?: StateStore;
  firmId?: string;
  agentId?: string;
  breaker?: CircuitBreaker;
  log?: DecisionLog;
}

export function createGuard(options: GuardOptions) {
  const store = options.store ?? new MemoryStore();
  const breaker = options.breaker ?? new CircuitBreaker(store);
  const wired = { ...options, store, breaker };
  const handler = createMcpHandler(() => buildGuardServer(wired, store));
  return {
    fetch: async (request: Request) => {
      const checked = await readStrictJsonRequest(request);
      if (checked.error) return checked.error;
      return handler.fetch(checked.request);
    },
    store,
    server: () => buildGuardServer(wired, store),
    ready: () => store.ping(),
  };
}

export async function buildGuardServer(options: GuardOptions, store: StateStore = options.store ?? new MemoryStore()): Promise<McpServer> {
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
          return withSpan("gatepass.tool", { "gatepass.tool": tool.name }, async () => {
            let callArgs: Record<string, unknown>;
            try {
              callArgs = canonicalArgs(args ?? {});
            } catch {
              recordDecision("refuse", "arguments", false);
              return blocked("arguments", "The arguments could not be canonicalized. The tool was not called.");
            }
            const hashedArgs = argsHash(callArgs);
            try {
              await store.ping();
            } catch (error) {
              const reason = error instanceof StoreUnavailableError || error instanceof Error ? "store_unavailable" : "store_unavailable";
              recordDecision("refuse", reason, false);
              await options.breaker?.noteWriteFailure("store_error");
              return blocked(reason, "The store is unavailable. The tool was not called.");
            }
            let halted = false;
            try {
              halted = await killActive(store, options, tool.name);
            } catch {
              recordDecision("refuse", "store_unavailable", false);
              await options.breaker?.noteWriteFailure("store_error");
              return blocked("store_unavailable", "The store is unavailable. The tool was not called.");
            }
            recordKill(halted ? "halted" : "running");
            if (halted) {
              recordDecision("refuse", "halted", false);
              return blocked("halted", "The kill switch is halted. The tool was not called.");
            }
            await withSpan("gatepass.policy", { "gatepass.tool": tool.name, "gatepass.args_hash": hashedArgs }, async () => rule);
            if (rule === "approve") {
              const started = Date.now();
              const decision = await withSpan("gatepass.verify", { "gatepass.tool": tool.name, "gatepass.args_hash": hashedArgs }, async () =>
                authorizeCall({
                  tool: tool.name,
                  args: callArgs,
                  meta: ctx.mcpReq._meta as Record<string, unknown> | undefined,
                  revokedPayloads: revoked,
                  spent: new Set(),
                }),
              );
              recordVerifyMs(Date.now() - started);
              if (!decision.ok || !decision.payloadHash) {
                recordDecision("refuse", decision.reason, decision.reason === "replay");
                await noteRefusal(options, decision.reason !== "receipt_required");
                return blocked(decision.reason, blockMessage(decision.reason));
              }
              if (await store.isRevoked(decision.payloadHash)) {
                recordDecision("refuse", "revoked", false);
                await noteRefusal(options, false);
                return blocked("revoked", blockMessage("revoked"));
              }
              let spent: "spent" | "already_spent";
              try {
                spent = await withSpan("gatepass.spend", { "gatepass.record_id": decision.payloadHash }, () =>
                  store.spendReceipt(decision.payloadHash as string, decision.payloadHash as string),
                );
              } catch {
                recordDecision("refuse", "store_unavailable", false);
                await options.breaker?.noteWriteFailure("store_error");
                return blocked("store_unavailable", "The store is unavailable. The tool was not called.");
              }
              if (spent === "already_spent") {
                recordDecision("refuse", "replay", true);
                await noteRefusal(options, false);
                return blocked("replay", blockMessage("replay"));
              }
              const logged = await writeLog(options, { tool: tool.name, argsHash: hashedArgs, recordId: decision.payloadHash, decision: "allow" });
              if (!logged) {
                recordDecision("refuse", "log_unwritable", false);
                return blocked("log_unwritable", "The decision log could not be written. The tool was not called.");
              }
              let result: CallToolResult;
              try {
                result = await withSpan("gatepass.forward", { "gatepass.tool": tool.name, "gatepass.args_hash": hashedArgs }, () =>
                  options.upstream.callTool(tool.name, callArgs),
                );
              } catch {
                recordDecision("refuse", "upstream", false);
                await noteRefusal(options, false);
                return blocked("upstream", "The upstream tool failed.");
              }
              recordDecision(result.isError ? "refuse" : "allow", result.isError ? "upstream" : "ok", false);
              return result;
            }
            const logged = await writeLog(options, { tool: tool.name, argsHash: hashedArgs, recordId: null, decision: "allow" });
            if (!logged) {
              recordDecision("refuse", "log_unwritable", false);
              return blocked("log_unwritable", "The decision log could not be written. The tool was not called.");
            }
            try {
              const result = await withSpan("gatepass.forward", { "gatepass.tool": tool.name, "gatepass.args_hash": hashedArgs }, () =>
                options.upstream.callTool(tool.name, callArgs),
              );
              recordDecision("allow", "ok", false);
              return result;
            } catch {
              recordDecision("refuse", "upstream", false);
              await noteRefusal(options, false);
              return blocked("upstream", "The upstream tool failed.");
            }
          });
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

async function noteRefusal(options: GuardOptions, verifyFailure: boolean): Promise<void> {
  await options.breaker?.noteRefusal();
  if (verifyFailure) await options.breaker?.noteVerifyFailure();
}

async function writeLog(options: GuardOptions, entry: { tool: string; argsHash: string; recordId: string | null; decision: string }): Promise<boolean> {
  if (!options.log) return true;
  try {
    await options.log.append(JSON.stringify(entry));
    return true;
  } catch {
    await options.breaker?.noteWriteFailure("log_write_failure");
    return false;
  }
}

async function killActive(store: StateStore, options: GuardOptions, tool: string): Promise<boolean> {
  if ((await store.getKillSwitch("global")) === "halted") return true;
  if (options.firmId && (await store.getKillSwitch(`firm:${options.firmId}`)) === "halted") return true;
  if (options.agentId && (await store.getKillSwitch(`agent:${options.agentId}`)) === "halted") return true;
  return (await store.getKillSwitch(`tool:${tool}`)) === "halted";
}

function schemaFor(schema: Record<string, unknown> | undefined) {
  if (!schema) return z.object({}).passthrough();
  try {
    return fromJsonSchema(schema);
  } catch {
    return z.object({}).passthrough();
  }
}

function blocked(reason: string, text: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text" as const, text }],
    structuredContent: { status: "blocked", reason },
  };
}

function blockMessage(reason: string): string {
  if (reason === "receipt_required") {
    return `This tool needs a valid exact-action receipt. Put it in _meta.${RECEIPT_META}. The tool was not called.`;
  }
  return `The receipt was not accepted (${reason}). The tool was not called.`;
}
