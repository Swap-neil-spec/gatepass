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
import {
  DISPOSITION_KEY,
  JOINED_KEY,
  dispositionText,
  recordOutcome,
  type Disposition,
} from "./sep2848.js";

export const SEP2643_COMMIT = "36d1052cc930370c10df2d694ae0db1a1aa85c50";
export const AUTHORIZATION_META_KEY = "io.modelcontextprotocol/authorization";
export const AUTHORIZATION_CONTEXT_KEY = "io.modelcontextprotocol/authorization-context-id";
export const CLIENT_CAPABILITIES_KEY = "io.modelcontextprotocol/clientCapabilities";
export const TASKS_EXTENSION = "io.modelcontextprotocol/tasks";
export const APPROVAL_URL = "https://example.com/gatepass/approve";
export const EXACT_DETAIL_TYPE = "gatepass_exact_call";
export const CONSENT_TOOL = "consent_close";

const CONTROL = new Set(["agentId", "gatepassDecision", "unattended", "presence", "presenceStub", "namespaceId"]);
const TTL_MS = 604800000;
const POLL_MS = 5000;

let demoIds = false;
let demoCount = 0;

export function useDemoIds(): void {
  demoIds = true;
  demoCount = 0;
}

export function useRandomIds(): void {
  demoIds = false;
}

function freshHex(bytes: number): string {
  if (!demoIds) return randomBytes(bytes).toString("hex");
  demoCount += 1;
  return demoCount.toString(16).padStart(bytes * 2, "0").slice(-bytes * 2);
}

interface ClientCaps {
  url: boolean;
  form: boolean;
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
  disposition: Disposition | null;
  invocations: number;
  decisionRecordId: string | null;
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
  if (!caps || typeof caps !== "object" || Array.isArray(caps)) return { url: false, form: false, tasks: false };
  const record = caps as Record<string, unknown>;
  const elicitation = record.elicitation;
  const elicitationRecord =
    !!elicitation && typeof elicitation === "object" && !Array.isArray(elicitation)
      ? (elicitation as Record<string, unknown>)
      : null;
  const url = !!elicitationRecord && Object.hasOwn(elicitationRecord, "url");
  const form = !!elicitationRecord && (Object.hasOwn(elicitationRecord, "form") || Object.keys(elicitationRecord).length === 0);
  const extensions = record.extensions;
  const tasks =
    !!extensions &&
    typeof extensions === "object" &&
    !Array.isArray(extensions) &&
    Object.hasOwn(extensions, TASKS_EXTENSION);
  return { url, form, tasks };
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

function elicitationBody(params: unknown): Record<string, unknown> | null {
  if (!params || typeof params !== "object") return null;
  const responses = (params as { inputResponses?: unknown }).inputResponses;
  if (!responses || typeof responses !== "object" || Array.isArray(responses)) return null;
  const record = responses as Record<string, unknown>;
  const body = record.gatepass_consent ?? record.gatepass_approval;
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

function elicitationAction(params: unknown): string | null {
  const body = elicitationBody(params);
  const action = body?.action;
  return typeof action === "string" ? action : null;
}

function consentConfirmed(params: unknown): boolean {
  const body = elicitationBody(params);
  const content = body?.content;
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;
  return (content as { confirm?: unknown }).confirm === true;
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

function formMessage(item: Pending): string {
  return `Consent to this exact call of ${item.gateName} with arguments ${JSON.stringify(item.args)}. Accept writes a Decision Record for these arguments only. Decline writes a signed refusal. A later call with different arguments is rejected.`;
}

function denialShape(item: Pending, caps: ClientCaps, joined = false): Record<string, unknown> {
  if (item.mcpName === CONSENT_TOOL) {
    if (caps.form) {
      return {
        resultType: "input_required",
        inputRequests: {
          gatepass_consent: {
            method: "elicitation/create",
            params: {
              mode: "form",
              message: formMessage(item),
              requestedSchema: {
                type: "object",
                properties: {
                  confirm: {
                    type: "boolean",
                    title: "I consent to these exact arguments",
                    description: "True records a Decision Record for this call only.",
                  },
                },
                required: ["confirm"],
              },
            },
          },
        },
        requestState: item.requestState,
        _meta: envelope(item.contextId, "available"),
      };
    }
    return {
      resultType: "complete",
      isError: true,
      content: [
        {
          type: "text",
          text: "Needs a person to consent in a form. This client did not declare elicitation.form, so the form is not included.",
        },
      ],
      _meta: envelope(item.contextId, "undisclosed"),
    };
  }
  if (item.route === "reviewer" && caps.tasks && item.taskId) {
    const meta = envelope(item.contextId, "available", [{ type: "task" }]);
    if (joined) meta[JOINED_KEY] = true;
    return {
      resultType: "task",
      taskId: item.taskId,
      status: "working",
      statusMessage: joined
        ? "This call matched an existing approval task. No second call was scheduled."
        : "This call requires approval.",
      createdAt: item.createdAt,
      lastUpdatedAt: item.createdAt,
      ttlMs: TTL_MS,
      pollIntervalMs: POLL_MS,
      _meta: meta,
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

function successResult(text: string, disposition: Disposition | null): Record<string, unknown> {
  const result: Record<string, unknown> = {
    resultType: "complete",
    isError: false,
    content: [{ type: "text", text }],
  };
  if (disposition) result._meta = { [DISPOSITION_KEY]: disposition };
  return result;
}

function dispositionResult(item: Pending): Record<string, unknown> {
  const disposition = item.disposition;
  if (disposition === "approved-executed") return successResult(item.text, disposition);
  if (disposition === "denied-not-executed") {
    const result = errorResult(item, item.text, "unavailable");
    const meta = result._meta as Record<string, unknown>;
    meta[DISPOSITION_KEY] = disposition;
    return result;
  }
  return {
    resultType: "complete",
    isError: true,
    content: [{ type: "text", text: item.text }],
    _meta: disposition ? { [DISPOSITION_KEY]: disposition } : {},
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
  const nested = item.disposition ? dispositionResult(item) : item.isError
    ? errorResult(item, item.text, "unavailable")
    : successResult(item.text, null);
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

function openPending(
  gateway: Gateway,
  mcpName: string,
  gateName: string,
  route: ApprovalRoute,
  agentId: string,
  args: Record<string, unknown>,
): { item: Pending; joined: boolean } {
  const store = storeFor(gateway);
  const argsHash = exactArgsHash(args);
  const existing = store.items.find(
    (item) => item.status === "pending" && item.mcpName === mcpName && item.agentId === agentId && item.argsHash === argsHash,
  );
  if (existing) return { item: existing, joined: true };
  const item: Pending = {
    contextId: `authzctx_${freshHex(8)}`,
    taskId: route === "reviewer" ? `task_${freshHex(4)}` : null,
    mcpName,
    gateName,
    agentId,
    args,
    argsHash,
    route,
    requestState: freshHex(16),
    createdAt: DEMO_NOW,
    status: "pending",
    text: "",
    isError: true,
    disposition: null,
    invocations: 0,
    decisionRecordId: null,
  };
  store.items.push(item);
  return { item, joined: false };
}

function approvalSignal(item: Pending, raw: Record<string, unknown>, params: unknown): "approve" | "deny" | "wait" {
  if (item.route === "reviewer") return "wait";
  if (item.route === "attended") {
    const action = elicitationAction(params);
    const state = requestStateOf(params);
    if (state !== item.requestState) return "wait";
    if (item.mcpName === CONSENT_TOOL) {
      if (action === "accept" && consentConfirmed(params)) return "approve";
      if (action === "decline" || action === "cancel") return "deny";
      return "wait";
    }
    if (action === "accept") return "approve";
    if (action === "decline" || action === "cancel") return "deny";
    return "wait";
  }
  if (raw.gatepassDecision === "approve") return "approve";
  if (raw.gatepassDecision === "deny") return "deny";
  return "wait";
}

export type ReviewerFault = "execution-error" | "outcome-unknown" | "approved-not-executed";

function shadowOutput(gateName: string): Record<string, unknown> {
  return gateName === "close_transfer" ? { closed: false, shadow: true } : { queued: true, shadow: true };
}

function remember(gateway: Gateway, item: Pending, invoked: boolean): void {
  if (!item.disposition || !item.taskId) return;
  recordOutcome(gateway, {
    id: `oc_${freshHex(8)}`,
    taskId: item.taskId,
    contextId: item.contextId,
    tool: item.gateName,
    argsHash: item.argsHash,
    disposition: item.disposition,
    decisionRecordId: item.decisionRecordId,
    invoked,
    at: item.createdAt,
  });
}

function finishTask(gateway: Gateway, item: Pending, disposition: Disposition, text: string, invoked: boolean, doc: DecisionRecordDoc | null): Record<string, unknown> {
  item.status = disposition === "denied-not-executed" ? "denied" : "used";
  item.isError = disposition !== "approved-executed";
  item.disposition = disposition;
  item.decisionRecordId = doc?.id ?? null;
  item.text = doc ? `${text}\n${JSON.stringify(doc)}` : text;
  remember(gateway, item, invoked);
  return dispositionResult(item);
}

async function settle(
  gateway: Gateway,
  item: Pending,
  raw: Record<string, unknown>,
  decision: "approve" | "deny",
  fault?: ReviewerFault,
): Promise<Record<string, unknown>> {
  const task = item.route === "reviewer" && !!item.taskId;
  if (task && decision === "approve" && fault === "outcome-unknown") {
    item.invocations += 1;
    // The shadow callback runs and the return value is dropped. No success Decision Record is written.
    shadowOutput(item.gateName);
    return finishTask(gateway, item, "outcome-unknown", dispositionText("outcome-unknown"), true, null);
  }
  if (task && decision === "approve" && fault === "approved-not-executed") {
    return finishTask(gateway, item, "approved-not-executed", dispositionText("approved-not-executed"), false, null);
  }
  const ran = await runGated(
    gateway,
    item.gateName,
    {
      ...item.args,
      agentId: item.agentId,
      gatepassDecision: decision,
      presence: raw.presence === "webauthn_local" ? "webauthn_local" : raw.presence,
    },
    () => {
      item.invocations += 1;
      if (fault === "execution-error") throw new Error("callback_failed");
      return shadowOutput(item.gateName);
    },
  );
  if (decision === "approve" && ran.result?.status === "done") {
    const doc = decisionFromText(ran.text);
    if (task) return finishTask(gateway, item, "approved-executed", dispositionText("approved-executed"), true, doc);
    item.status = "used";
    item.text = ran.text;
    item.isError = false;
    item.decisionRecordId = doc?.id ?? null;
    return successResult(ran.text, null);
  }
  if (decision === "approve" && ran.result?.reason === "presence_required") {
    return errorResult(item, "Denied (presence_required). The permit request is still open.", "undisclosed");
  }
  if (task && decision === "approve" && ran.result?.reason === "execute_failed") {
    return finishTask(gateway, item, "execution-error", dispositionText("execution-error"), true, null);
  }
  const doc = decisionFromText(ran.text);
  if (task) {
    const detail = decision === "deny" ? "" : ` ${ran.text.split("\n")[0] ?? ""}`.trimEnd();
    return finishTask(
      gateway,
      item,
      "denied-not-executed",
      `${dispositionText("denied-not-executed")}${detail ? ` ${detail}` : ""}`,
      false,
      doc,
    );
  }
  item.status = "denied";
  item.isError = true;
  item.decisionRecordId = doc?.id ?? null;
  const lead =
    item.mcpName === CONSENT_TOOL || decision === "deny"
      ? "The access request was not approved. Signed refusal. The tool was not invoked."
      : ran.text;
  item.text = doc ? `${lead}\n${JSON.stringify(doc)}` : lead;
  return errorResult(item, item.text, "unavailable");
}

export async function settleReviewerTask(
  gateway: Gateway,
  taskId: string,
  decision: "approve" | "deny",
  fault?: ReviewerFault,
): Promise<"settled" | "missing"> {
  const item = storeFor(gateway).items.find((row) => row.taskId === taskId);
  if (!item || item.status !== "pending") return "missing";
  await settle(gateway, item, { presence: "webauthn_local" }, decision, fault);
  return "settled";
}

export function reviewerInvocations(gateway: Gateway, taskId: string): number {
  return storeFor(gateway).items.find((row) => row.taskId === taskId)?.invocations ?? 0;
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
    const opened = openPending(gateway, name, gateName, route, cleaned.agentId, cleaned.args);
    opened.item.status = "denied";
    opened.item.text = "Denied (unattended_denied).";
    return rpcResult(id, errorResult(opened.item, opened.item.text, "unavailable"));
  }

  const probe = await runGated(gateway, gateName, { ...cleaned.args, agentId: cleaned.agentId });
  if (probe.result?.status === "denied") {
    const final = probe.result.reason === "agent_revoked" || probe.result.reason === "permit_revoked" || probe.result.reason === "unattended_denied";
    if (final) {
      const opened = openPending(gateway, name, gateName, route, cleaned.agentId, cleaned.args);
      opened.item.status = "denied";
      opened.item.text = probe.text;
      return rpcResult(id, errorResult(opened.item, probe.text, "unavailable"));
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

  const opened = openPending(gateway, name, gateName, route, cleaned.agentId, cleaned.args);
  return rpcResult(id, denialShape(opened.item, caps, opened.joined));
}
