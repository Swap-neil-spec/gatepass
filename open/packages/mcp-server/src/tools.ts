import {
  McpServer,
  createRequestStateCodec,
  inputRequired,
  inputResponse,
  type CallToolResult,
  type InputRequiredResult,
} from "@modelcontextprotocol/server";
import * as z from "zod";
import type { ServerConfig } from "./config.js";
import { randomId } from "@gatepass/receipt";
import { ApprovalStore, type ApprovalRequest } from "./store.js";

const argsSchema = z.record(z.string(), z.unknown());

const requestSchema = z.object({
  firmId: z.string().describe("Firm id. Lowercase letters, digits, underscore, or hyphen."),
  agentId: z.string().describe("Agent id. Must differ from the person who approves."),
  permitId: z.string().describe("Permit id for this action."),
  tool: z.string().describe("Tool name, lowercase letters, digits, and underscores."),
  args: argsSchema.describe("Exact tool arguments. Canonicalized with RFC 8785 before the action hash. Do not put caseRef here."),
  caseRef: z.string().describe("Case reference, such as WIRE-4401. It is not part of the argument hash."),
  idempotencyKey: z.string().describe("Retry key. The same key and the same arguments return the same request. A different argument hash is drift."),
  approverLabel: z.string().describe("Name shown to the person, such as J. Rivera."),
});

const statusSchema = z.object({
  id: z.string().optional().describe("Approval request id."),
  idempotencyKey: z.string().optional().describe("Idempotency key used on request_approval."),
});

const verifySchema = z.object({
  receipt: z.unknown().describe("Decision Record JSON from request_approval."),
  args: argsSchema.optional().describe("Arguments to bind. A mismatch returns Tampered."),
});

interface RoundState {
  id: string;
  actionHash: string;
  jti: string;
}

type ToolResult = CallToolResult | InputRequiredResult;

export function registerTools(server: McpServer, store: ApprovalStore, config: ServerConfig, codec: ReturnType<typeof createRequestStateCodec<RoundState>>): void {
  server.registerTool(
    "request_approval",
    {
      title: "Request approval",
      description: "Ask a person to approve one exact tool call with a passkey. The call pauses on the phone approver and completes with a Decision Record. Retries use the same idempotency key.",
      inputSchema: requestSchema,
      annotations: {
        title: "Request approval",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async (args, ctx): Promise<ToolResult> => requestApproval(args, ctx, store, config, codec),
  );

  server.registerTool(
    "get_approval_status",
    {
      title: "Get approval status",
      description: "Read one approval request by id or idempotency key. Does not change it.",
      inputSchema: statusSchema,
      annotations: {
        title: "Get approval status",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args, ctx) => {
      const tenant = tenantOf(ctx);
      const request = args.id ? store.get(args.id) : args.idempotencyKey ? store.findByKey(tenant, args.idempotencyKey) : null;
      if (!request || request.tenant !== tenant) return toolError("not_found", "No approval request matches that id for this caller.");
      return toolOk(view(request));
    },
  );

  server.registerTool(
    "verify_receipt",
    {
      title: "Verify receipt",
      description: "Check a Decision Record. Returns Valid, Tampered, Revoked, or Rejected. Does not execute the tool.",
      inputSchema: verifySchema,
      annotations: {
        title: "Verify receipt",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const result = store.check(args.receipt, args.args);
      return toolOk({ status: result.status, signatureOk: result.signatureOk, errors: result.errors, id: result.id });
    },
  );
}

async function requestApproval(
  args: z.infer<typeof requestSchema>,
  ctx: ToolContext,
  store: ApprovalStore,
  config: ServerConfig,
  codec: ReturnType<typeof createRequestStateCodec<RoundState>>,
): Promise<ToolResult> {
  const tenant = tenantOf(ctx);
  const state = ctx.mcpReq.requestState<RoundState>();
  if (!state) {
    if (!urlModeAvailable(ctx)) {
      return toolError("elicitation_url", "This client did not declare elicitation.url. The passkey step uses URL mode.");
    }
    let begun;
    try {
      begun = store.begin({
        tenant,
        idempotencyKey: args.idempotencyKey,
        action: { firmId: args.firmId, agentId: args.agentId, permitId: args.permitId, tool: args.tool, args: args.args },
        caseRef: args.caseRef,
        approverLabel: args.approverLabel,
      });
    } catch {
      return toolError("arguments", "The arguments could not be canonicalized. Use JSON values only.");
    }
    if (begun.kind === "limited") return toolError("rate_limited", "Too many new approval requests. Wait a minute and retry the same idempotency key.");
    if (begun.kind === "drift") {
      return toolError("drift", "This idempotency key was already used for a different action hash. Start a new key.");
    }
    if (begun.kind === "existing" && begun.request.status !== "pending") return toolOk(view(begun.request));
    const request = begun.request;
    const url = begun.kind === "created" ? begun.url : existingUrl(config, request);
    if (!url) return toolOk(view(request));
    return inputRequired({
      inputRequests: {
        passkey: inputRequired.elicitUrl({
          message: `Approve ${request.action.tool} ${request.caseRef} with your passkey. The arguments are bound to ${request.actionHash}.`,
          url,
        }),
      },
      requestState: await codec.mint(
        { id: request.id, actionHash: request.actionHash, jti: randomId("st") },
        ctx as Parameters<typeof codec.mint>[1],
      ),
    });
  }

  if (!store.consumeRound(state.jti)) {
    return toolError("replay", "This approval round was already used.");
  }
  const request = store.get(state.id);
  if (!request || request.tenant !== tenant || request.actionHash !== state.actionHash) {
    return toolError("drift", "The approval round does not match this action.");
  }
  const response = inputResponse(ctx.mcpReq.inputResponses, "passkey");
  if (response.kind === "elicit" && response.action === "decline") {
    store.decline(request.id, tenant);
    return toolError("denied", "The approval was declined.");
  }
  if (response.kind === "elicit" && response.action === "cancel") {
    store.cancel(request.id, tenant);
    return toolError("cancelled", "The approval was cancelled.");
  }
  if (response.kind !== "elicit" || response.action !== "accept") {
    return toolError("elicitation", "The passkey step did not return accept, decline, or cancel.");
  }
  const remaining = Math.max(1, request.expiresAt - Date.now());
  const settled = await store.wait(request.id, ctx.mcpReq.signal, remaining);
  if (!settled) return toolError("not_found", "The approval request is gone.");
  if (settled.status === "pending" || settled.status === "expired") {
    return toolError("timeout", "The passkey step timed out. The action was not approved.");
  }
  return toolOk(view(settled));
}

function existingUrl(config: ServerConfig, request: ApprovalRequest): string | null {
  if (request.status !== "pending") return null;
  const page = new URL(config.approverUrl);
  page.hash = new URLSearchParams({ v: "1", id: request.id, callback: `${config.publicBase}/v1/approvals/${request.id}` }).toString();
  return page.href;
}

function view(request: ApprovalRequest): Record<string, unknown> {
  return {
    status: request.status,
    id: request.id,
    actionHash: request.actionHash,
    verdict: request.verdict,
    receipt: request.record,
  };
}

function toolOk(body: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(body) }],
    structuredContent: body,
  };
}

function toolError(status: string, message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
    structuredContent: { status },
  };
}

interface ToolContext {
  mcpReq: {
    requestState<T>(): T | undefined;
    inputResponses?: Record<string, unknown>;
    signal: AbortSignal;
    envelope?: {
    clientCapabilities?: { elicitation?: Record<string, unknown> };
    "io.modelcontextprotocol/clientCapabilities"?: { elicitation?: Record<string, unknown> };
  };
  };
  http?: { authInfo?: { clientId: string; extra?: Record<string, unknown> } };
}

function tenantOf(ctx: ToolContext): string {
  const sub = ctx.http?.authInfo?.extra?.sub;
  if (typeof sub === "string" && sub.length > 0) return sub;
  return ctx.http?.authInfo?.clientId ?? "local";
}

function urlModeAvailable(ctx: ToolContext): boolean {
  const envelope = ctx.mcpReq.envelope;
  if (!envelope) return true;
  const caps = envelope.clientCapabilities ?? envelope["io.modelcontextprotocol/clientCapabilities"];
  const elicitation = caps?.elicitation;
  return !!elicitation && Object.hasOwn(elicitation, "url");
}

export function createCodec(config: ServerConfig) {
  return createRequestStateCodec<RoundState>({
    key: config.stateSecret,
    ttlSeconds: Math.ceil(config.approvalWindowMs / 1000) + 30,
    bind: (ctx) => {
      const http = (ctx as ToolContext).http;
      const sub = http?.authInfo?.extra?.sub;
      const tenant = typeof sub === "string" && sub.length > 0 ? sub : http?.authInfo?.clientId ?? "local";
      return `tools/call\0${tenant}`;
    },
  });
}
