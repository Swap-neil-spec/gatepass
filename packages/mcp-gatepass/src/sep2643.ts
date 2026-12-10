/**
 * Experimental adapter for draft SEP-2643.
 * Commit 36d1052cc930370c10df2d694ae0db1a1aa85c50 (16 November 2026) on
 * https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2643
 * The pull request was still a draft on 26 November 2026. This file is not
 * an MCP standard and it is not a conformance claim.
 */
import { randomBytes } from "node:crypto";
import { canonical, digest, type DecisionRecordDoc, type Gateway } from "@gatepass/kit";
import { DEMO_AGENT, DEMO_NOW, ROUTED_MCP, gateArgSpec, routeForGate, runGated, type ApprovalRoute } from "./session.js";

export const SEP2643_COMMIT = "36d1052cc930370c10df2d694ae0db1a1aa85c50";
export const AUTHORIZATION_META_KEY = "io.modelcontextprotocol/authorization";
export const AUTHORIZATION_CONTEXT_KEY = "io.modelcontextprotocol/authorization-context-id";
export const CLIENT_CAPABILITIES_KEY = "io.modelcontextprotocol/clientCapabilities";
export const TASKS_EXTENSION = "io.modelcontextprotocol/tasks";
export const APPROVAL_URL = "https://example.com/gatepass/approve";
export const EXACT_DETAIL_TYPE = "gatepass_exact_call";

const CONTROL = new Set(["agentId", "gatepassDecision", "unattended", "presence", "presenceStub", "namespaceId"]);
const TTL_MS = 604800000;
const POLL_MS = 5000;

interface ClientCaps {
  url: boolean;
  tasks: boolean;
}

interface Pending {
  contextId: string;
  taskId: string | null;
  mcpName: string;
  gateName: string;
  agentId: string;
  args: Record<string, unknown>;
  argsHash: string;
  route: ApprovalRoute;
  requestState: string;
  createdAt: string;
  status: "pending" | "used" | "denied";
  text: string;
  isError: boolean;
}

interface Store {
  items: Pending[];
}

const stores = new WeakMap<Gateway, Store>();

function storeFor(gateway: Gateway): Store {
  let store = stores.get(gateway);
  if (!store) {
    store = { items: [] };
    stores.set(gateway, store);
  }
  return store;
}

export function exactArgsHash(args: Record<string, unknown>): string {
  return digest(canonical(args));
}

function metaOf(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const meta = (value as { _meta?: unknown })._meta;
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return {};
  return meta as Record<string, unknown>;
}

export function readClientCaps(params: unknown): ClientCaps {
  const caps = metaOf(params)[CLIENT_CAPABILITIES_KEY];
  if (!caps || typeof caps !== "object" || Array.isArray(caps)) return { url: false, tasks: false };
  const record = caps as Record<string, unknown>;
  const elicitation = record.elicitation;
  const url =
    !!elicitation &&
    typeof elicitation === "object" &&
    !Array.isArray(elicitation) &&
    Object.hasOwn(elicitation, "url");
  const extensions = record.extensions;
  const tasks =
    !!extensions &&
    typeof extensions === "object" &&
    !Array.isArray(extensions) &&
    Object.hasOwn(extensions, TASKS_EXTENSION);
  return { url, tasks };
}

function contextIdOf(params: unknown): string | null {
  const value = metaOf(params)[AUTHORIZATION_CONTEXT_KEY];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function requestStateOf(params: unknown): string | null {
  if (!params || typeof params !== "object") return null;
  const value = (params as { requestState?: unknown }).requestState;
  return typeof value === "string" ? value : null;
}

function elicitationAction(params: unknown): string | null {
  if (!params || typeof params !== "object") return null;
  const responses = (params as { inputResponses?: unknown }).inputResponses;
  if (!responses || typeof responses !== "object" || Array.isArray(responses)) return null;
  const approval = (responses as Record<string, unknown>).gatepass_approval;
  if (!approval || typeof approval !== "object" || Array.isArray(approval)) return null;
  const action = (approval as { action?: unknown }).action;
  return typeof action === "string" ? action : null;
}

function envelope(contextId: string, remediation: "available" | "unavailable" | "undisclosed", hints?: unknown[]): Record<string, unknown> {
  const body: Record<string, unknown> = {
    reason: "insufficient_authorization",
    remediation,
    authorizationContextId: contextId,
  };
  if (remediation === "available" && hints && hints.length > 0) body.remediationHints = hints;
  return { [AUTHORIZATION_META_KEY]: body };
}

function rpcResult(id: unknown, result: Record<string, unknown>): Record<string, unknown> {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

function cleanArgs(
  raw: Record<string, unknown>,
  gateName: string,
): { ok: true; args: Record<string, unknown>; agentId: string } | { ok: false } {
  const spec = gateArgSpec(gateName);
  if (!spec) return { ok: false };
  for (const key of Object.keys(raw)) {
    if (CONTROL.has(key)) continue;
    if (!spec.required.includes(key)) return { ok: false };
  }
  const args: Record<string, unknown> = {};
  for (const key of spec.required) {
    if (!Object.hasOwn(raw, key)) return { ok: false };
    if (typeof raw[key] !== spec.types[key]) return { ok: false };
    args[key] = raw[key];
  }
  const agentId = typeof raw.agentId === "string" ? raw.agentId : DEMO_AGENT;
  return { ok: true, args, agentId };
}

function parseDoc(text: string): DecisionRecordDoc | null {
  const at = text.lastIndexOf("\n{");
  if (at === -1) return null;
  try {
    return JSON.parse(text.slice(at + 1)) as DecisionRecordDoc;
  } catch {
    return null;
  }
}

export function decisionFromText(text: string): DecisionRecordDoc | null {
  return parseDoc(text);
}

function authorizationDetails(item: Pending): Record<string, unknown> {
  return {
    type: "authorization_remediation",
    authorization_details: [
      {
        type: EXACT_DETAIL_TYPE,
        actions: ["execute"],
        tool: item.gateName,
        arguments: item.args,
        args_hash: item.argsHash,
      },
    ],
  };
}

function denialShape(item: Pending, caps: ClientCaps): Record<string, unknown> {
  if (item.route === "reviewer" && caps.tasks && item.taskId) {
    return {
      resultType: "task",
      taskId: item.taskId,
      status: "working",
      createdAt: item.createdAt,
      lastUpdatedAt: item.createdAt,
      ttlMs: TTL_MS,
      pollIntervalMs: POLL_MS,
      _meta: envelope(item.contextId, "available", [{ type: "task" }]),
    };
  }
  if (item.route === "attended" && caps.url) {
    return {
      resultType: "input_required",
      inputRequests: {
        gatepass_approval: {
          method: "elicitation/create",
          params: {
            mode: "url",
            url: APPROVAL_URL,
            message: "Open this page to approve these exact arguments. This stub does not serve the page.",
          },
        },
      },
      requestState: item.requestState,
      _meta: envelope(item.contextId, "available", [{ type: "url" }]),
    };
  }
  if (item.route === "transaction") {
    return {
      resultType: "complete",
      isError: true,
      content: [
        {
          type: "text",
          text: "Current authorization does not cover this call. A single-use permit for these exact arguments is required.",
        },
      ],
      _meta: envelope(item.contextId, "available", [authorizationDetails(item)]),
    };
  }
  const text =
    item.route === "reviewer"
      ? "Needs a reviewer on the queue. This client did not declare the tasks extension, so no task is included."
      : "Needs a person at the approval URL. This client did not declare elicitation.url, so the URL is not included.";
  return {
    resultType: "complete",
    isError: true,
    content: [{ type: "text", text }],
    _meta: envelope(item.contextId, "undisclosed"),
  };
}

function errorResult(item: Pending, text: string, remediation: "unavailable" | "undisclosed"): Record<string, unknown> {
  return {
    resultType: "complete",
    isError: true,
    content: [{ type: "text", text }],
    _meta: envelope(item.contextId, remediation),
  };
}

function successResult(text: string): Record<string, unknown> {
  return {
    resultType: "complete",
    isError: false,
    content: [{ type: "text", text }],
  };
}

function taskPoll(item: Pending): Record<string, unknown> {
  if (item.status === "pending") {
    return {
      resultType: "complete",
      taskId: item.taskId,
      status: "working",
      createdAt: item.createdAt,
      lastUpdatedAt: item.createdAt,
      ttlMs: TTL_MS,
      pollIntervalMs: POLL_MS,
      _meta: envelope(item.contextId, "available", [{ type: "task" }]),
    };
  }
  const nested = item.isError
    ? errorResult(item, item.text, "unavailable")
    : successResult(item.text);
  return {
    resultType: "complete",
    taskId: item.taskId,
    status: "completed",
    createdAt: item.createdAt,
    lastUpdatedAt: item.createdAt,
    ttlMs: TTL_MS,
    result: nested,
  };
}

function openPending(gateway: Gateway, mcpName: string, gateName: string, route: ApprovalRoute, agentId: string, args: Record<string, unknown>): Pending {
  const store = storeFor(gateway);
  const argsHash = exactArgsHash(args);
  const existing = store.items.find(
    (item) => item.status === "pending" && item.mcpName === mcpName && item.agentId === agentId && item.argsHash === argsHash,
  );
  if (existing) return existing;
  const item: Pending = {
    contextId: `authzctx_${randomBytes(8).toString("hex")}`,
    taskId: route === "reviewer" ? `task_${randomBytes(4).toString("hex")}` : null,
    mcpName,
    gateName,
    agentId,
    args,
    argsHash,
    route,
    requestState: randomBytes(16).toString("base64url"),
    createdAt: DEMO_NOW,
    status: "pending",
    text: "",
    isError: true,
  };
  store.items.push(item);
  return item;
}

function approvalSignal(item: Pending, raw: Record<string, unknown>, params: unknown): "approve" | "deny" | "wait" {
  if (item.route === "reviewer") return "wait";
  if (item.route === "attended") {
    const action = elicitationAction(params);
    const state = requestStateOf(params);
    if (action === "accept" && state === item.requestState) return "approve";
    if ((action === "decline" || action === "cancel") && state === item.requestState) return "deny";
    return "wait";
  }
  if (raw.gatepassDecision === "approve") return "approve";
  if (raw.gatepassDecision === "deny") return "deny";
  return "wait";
}

async function settle(gateway: Gateway, item: Pending, raw: Record<string, unknown>, decision: "approve" | "deny"): Promise<Record<string, unknown>> {
  const ran = await runGated(gateway, item.gateName, {
    ...item.args,
    agentId: item.agentId,
    gatepassDecision: decision,
    presence: raw.presence === "webauthn_local" ? "webauthn_local" : raw.presence,
  });
  if (decision === "approve" && ran.result?.status === "done") {
    item.status = "used";
    item.text = ran.text;
    item.isError = false;
    return successResult(ran.text);
  }
  if (decision === "approve" && ran.result?.reason === "presence_required") {
    return errorResult(
      item,
      "Denied (presence_required). The permit request is still open.",
      "undisclosed",
    );
  }
  item.status = "denied";
  item.text = decision === "deny" ? "The access request was not approved." : ran.text;
  item.isError = true;
  if (ran.text.includes("{")) item.text = `${item.text}\n${ran.text.slice(ran.text.lastIndexOf("{"))}`;
  return errorResult(item, item.text, "unavailable");
}

export async function settleReviewerTask(
  gateway: Gateway,
  taskId: string,
  decision: "approve" | "deny",
): Promise<"settled" | "missing"> {
  const item = storeFor(gateway).items.find((row) => row.taskId === taskId);
  if (!item || item.status !== "pending") return "missing";
  await settle(gateway, item, { presence: "webauthn_local" }, decision);
  return "settled";
}

export function handleTasksGet(gateway: Gateway, id: unknown, params: unknown): Record<string, unknown> {
  const taskId = params && typeof params === "object" ? (params as { taskId?: unknown }).taskId : undefined;
  if (typeof taskId !== "string" || taskId.length === 0) return rpcError(id, -32602, "invalid_params");
  const item = storeFor(gateway).items.find((row) => row.taskId === taskId);
  if (!item) return rpcError(id, -32602, "task_unknown");
  return rpcResult(id, taskPoll(item));
}

export async function handleToolsCall(
  gateway: Gateway,
  id: unknown,
  name: string,
  raw: Record<string, unknown>,
  params: unknown,
): Promise<Record<string, unknown> | null> {
  const gateName = ROUTED_MCP[name];
  if (!gateName) return null;
  const route = routeForGate(gateName);
  if (!route) return null;
  const cleaned = cleanArgs(raw, gateName);
  if (!cleaned.ok) return rpcError(id, -32602, "invalid_params");
  if (typeof raw.namespaceId === "string" && raw.namespaceId !== gateway.namespace().id) {
    return rpcResult(id, {
      resultType: "complete",
      isError: true,
      content: [{ type: "text", text: "Denied (namespace_mismatch)." }],
    });
  }

  const caps = readClientCaps(params);
  const argsHash = exactArgsHash(cleaned.args);
  const echoed = contextIdOf(params);
  if (echoed) {
    const item = storeFor(gateway).items.find((row) => row.contextId === echoed);
    if (item && item.mcpName === name && item.agentId === cleaned.agentId) {
      if (item.argsHash !== argsHash) {
        const rejected = await runGated(gateway, item.gateName, {
          ...cleaned.args,
          agentId: cleaned.agentId,
          gatepassDecision: "deny",
          presence: "webauthn_local",
        });
        const text = rejected.text.startsWith("Denied")
          ? rejected.text
          : `Denied (arguments_changed). ${rejected.text}`;
        return rpcResult(id, {
          resultType: "complete",
          isError: true,
          content: [{ type: "text", text: `Denied (arguments_changed). The arguments do not match the permit request.\n${text}` }],
          _meta: envelope(item.contextId, "unavailable"),
        });
      }
      if (item.status !== "pending") {
        return rpcResult(id, errorResult(item, "Denied (permit_spent). That permit request is already settled.", "unavailable"));
      }
      const signal = approvalSignal(item, raw, params);
      if (signal === "wait") return rpcResult(id, denialShape(item, caps));
      if (signal === "approve" && raw.presence !== "webauthn_local") {
        return rpcResult(id, denialShape(item, caps));
      }
      const settled = await settle(gateway, item, raw, signal);
      return rpcResult(id, settled);
    }
  }

  if (raw.unattended === true) {
    const item = openPending(gateway, name, gateName, route, cleaned.agentId, cleaned.args);
    item.status = "denied";
    item.text = "Denied (unattended_denied).";
    return rpcResult(id, errorResult(item, item.text, "unavailable"));
  }

  const probe = await runGated(gateway, gateName, { ...cleaned.args, agentId: cleaned.agentId });
  if (probe.result?.status === "denied") {
    const final = probe.result.reason === "agent_revoked" || probe.result.reason === "permit_revoked" || probe.result.reason === "unattended_denied";
    if (final) {
      const item = openPending(gateway, name, gateName, route, cleaned.agentId, cleaned.args);
      item.status = "denied";
      item.text = probe.text;
      return rpcResult(id, errorResult(item, probe.text, "unavailable"));
    }
    return rpcResult(id, {
      resultType: "complete",
      isError: probe.isError,
      content: [{ type: "text", text: probe.text }],
    });
  }
  if (probe.result?.status !== "challenge") {
    return rpcResult(id, {
      resultType: "complete",
      isError: probe.isError,
      content: [{ type: "text", text: probe.text }],
    });
  }

  const item = openPending(gateway, name, gateName, route, cleaned.agentId, cleaned.args);
  return rpcResult(id, denialShape(item, caps));
}
