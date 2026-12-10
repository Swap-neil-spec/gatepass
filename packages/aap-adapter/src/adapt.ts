import {
  demoPrivateKey,
  demoPublicKey,
  evaluate,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  parsePolicy,
  verifyDecisionRecord,
  type DecisionCheck,
  type DecisionRecordDoc,
  type Policy,
} from "@gatepass/kit";

const LOWER_ID = /^[a-z0-9_-]{3,64}$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{4,80}$/;
const TOOL_NAME = /^[a-z0-9_]{2,64}$/;
const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const LABEL = /^[A-Za-z0-9 .(),'-]{2,80}$/;
const ROLE = /^[a-z]{3,32}$/;
const VERSION = /^v\d+\.\d+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DURATION = /^[1-9][0-9]*(s|m|h)$/;
const MODEL_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;

const REQUEST_KEYS = new Set([
  "id",
  "tool",
  "server",
  "arguments",
  "timeout",
  "agent_reasoning",
  "context",
  "status",
  "created_at",
  "deadline_at",
  "decision",
  "consumption",
]);

const DECISION_KEYS = new Set(["status", "note", "decided_at", "expires_at"]);

const MANDATE_KEYS = new Set([
  "requesterId",
  "approverId",
  "approverLabel",
  "namespaceId",
  "profileId",
  "playbookId",
  "playbookVersion",
  "firmId",
  "firmLabel",
  "agentRole",
  "agentVersion",
  "modelVersion",
  "promptHash",
  "outputHash",
]);

export interface AapMandate {
  requesterId: string;
  approverId: string;
  approverLabel: string;
  namespaceId: string;
  profileId: string;
  playbookId: string;
  playbookVersion: string;
  firmId: string;
  firmLabel: string;
  agentRole: string;
  agentVersion: string;
  modelVersion: string | null;
  promptHash: string | null;
  outputHash: string | null;
}

export interface AapAdaptResult {
  record: DecisionRecordDoc;
  check: DecisionCheck;
}

export function adaptAapApproval(input: { request: unknown; mandate: unknown; policy: unknown; now?: string }): AapAdaptResult {
  const request = parseRequest(input.request);
  const mandate = parseMandate(input.mandate);
  if (request.status !== "approved" || !request.decision || request.decision.status !== "approved") {
    throw new Error("aap_not_approved");
  }
  const decision = request.decision;
  if (!decision.expires_at) throw new Error("aap_shape");
  const decidedAt = toIso(decision.decided_at);
  const aapExpires = toIso(decision.expires_at);
  if (Date.parse(aapExpires) <= Date.parse(decidedAt)) throw new Error("aap_expired");
  const now = input.now ? toIso(input.now) : new Date(Date.parse(decidedAt) + 10_000).toISOString();
  if (Date.parse(now) < Date.parse(decidedAt)) throw new Error("aap_not_yet");
  if (Date.parse(now) >= Date.parse(aapExpires)) throw new Error("aap_expired");

  const policy = parsePolicy(input.policy);
  const effect = policy.tools[request.tool]?.effect;
  if (!effect) throw new Error("unknown_tool");
  if (effect !== "send" && effect !== "close") throw new Error("aap_standing");
  const caseRef = request.arguments.caseRef;
  if (typeof caseRef !== "string" || !CASE_REF.test(caseRef)) throw new Error("case_ref_required");

  const permit = issuePermit(
    {
      id: permitId(mandate.requesterId),
      firmId: mandate.firmId,
      agentId: mandate.requesterId,
      taskClass: "acat_status",
      tools: toolsFor(policy, request.tool),
      issuedAt: new Date(Date.parse(now) - 3_600_000).toISOString(),
      expiresAt: new Date(Date.parse(now) + 86_400_000).toISOString(),
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
  const action = {
    firmId: mandate.firmId,
    firmLabel: mandate.firmLabel,
    agentId: mandate.requesterId,
    agentRole: mandate.agentRole,
    agentVersion: mandate.agentVersion,
    permitId: permit.id,
    tool: request.tool,
    args: request.arguments,
  };
  const approval = issueApproval({
    id: approvalId(request.id),
    action,
    permit,
    approverId: mandate.approverId,
    approverLabel: mandate.approverLabel,
    decision: "approve",
    decidedAt,
    approvalWindowSeconds: policy.approvalWindowSeconds,
    privateKey: demoPrivateKey("approver"),
  });
  const gate = evaluate({
    now,
    policy,
    permit,
    action,
    approval,
    approverKeys: { [mandate.approverId]: demoPublicKey("approver") },
  });
  if (gate.outcome !== "allow" || gate.reason !== "approved") throw new Error(gate.reason);
  const result = effect === "close" ? "would_have_closed" : "would_have_sent";
  const receipt = issueReceipt({
    id: receiptId(request.id),
    policy,
    action,
    permit,
    approval,
    approverKeys: { [mandate.approverId]: demoPublicKey("approver") },
    now,
    result,
    prevHash: null,
    synthetic: true,
    caseRef,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const record = issueDecisionRecord({
    id: recordId(request.id),
    receipt,
    namespaceId: mandate.namespaceId,
    profileId: mandate.profileId,
    playbookId: mandate.playbookId,
    playbookVersion: mandate.playbookVersion,
    policyId: policy.id,
    policyVersion: policy.version,
    prevHash: null,
    presence: "software",
    modelVersion: mandate.modelVersion,
    promptHash: mandate.promptHash,
    outputHash: mandate.outputHash,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return { record, check: verifyDecisionRecord(record, { args: request.arguments }) };
}

function parseRequest(value: unknown): {
  id: string;
  tool: string;
  arguments: Record<string, unknown>;
  status: string;
  decision: { status: string; decided_at: string; expires_at?: string } | null;
} {
  const record = plain(value, REQUEST_KEYS, ["id", "tool", "arguments", "timeout", "status", "created_at", "deadline_at"]);
  if (typeof record.id !== "string" || !UUID.test(record.id)) throw new Error("aap_shape");
  if (typeof record.tool !== "string" || !TOOL_NAME.test(record.tool)) throw new Error("tool_name");
  if (record.server !== undefined && (typeof record.server !== "string" || record.server.length < 1 || record.server.length > 80)) {
    throw new Error("aap_shape");
  }
  if (!isPlain(record.arguments)) throw new Error("aap_shape");
  if (typeof record.timeout !== "string" || !DURATION.test(record.timeout)) throw new Error("aap_shape");
  if (record.agent_reasoning !== undefined && (typeof record.agent_reasoning !== "string" || record.agent_reasoning.length > 2000)) {
    throw new Error("aap_shape");
  }
  if (record.context !== undefined && !isPlain(record.context)) throw new Error("aap_shape");
  if (!["pending", "approved", "denied", "expired", "cancelled"].includes(String(record.status))) throw new Error("aap_shape");
  toIso(String(record.created_at));
  toIso(String(record.deadline_at));
  if (record.consumption !== undefined) parseConsumption(record.consumption);
  const decision = record.decision === undefined ? null : parseDecision(record.decision);
  if (record.status === "pending") {
    if (decision) throw new Error("aap_shape");
    return { id: record.id, tool: record.tool, arguments: record.arguments, status: "pending", decision: null };
  }
  if (!decision || decision.status !== record.status) throw new Error("aap_shape");
  return { id: record.id, tool: record.tool, arguments: record.arguments, status: String(record.status), decision };
}

function parseDecision(value: unknown): { status: string; decided_at: string; expires_at?: string } {
  const record = plain(value, DECISION_KEYS, ["status", "decided_at"]);
  if (!["approved", "denied", "expired", "cancelled"].includes(String(record.status))) throw new Error("aap_shape");
  if (record.note !== undefined && typeof record.note !== "string") throw new Error("aap_shape");
  const decided_at = toIso(String(record.decided_at));
  if (record.status === "approved") {
    if (typeof record.expires_at !== "string") throw new Error("aap_shape");
    return { status: "approved", decided_at, expires_at: toIso(record.expires_at) };
  }
  if (record.expires_at !== undefined) throw new Error("aap_shape");
  return { status: String(record.status), decided_at };
}

function parseConsumption(value: unknown): void {
  if (!isPlain(value) || typeof value.consumed_at !== "string") throw new Error("aap_shape");
  toIso(value.consumed_at);
}

function parseMandate(value: unknown): AapMandate {
  const record = plain(value, MANDATE_KEYS, [
    "requesterId",
    "approverId",
    "approverLabel",
    "namespaceId",
    "profileId",
    "playbookId",
    "playbookVersion",
    "firmId",
    "firmLabel",
    "agentRole",
    "agentVersion",
  ]);
  if (!LOWER_ID.test(String(record.requesterId)) || !LOWER_ID.test(String(record.approverId))) throw new Error("mandate_invalid");
  if (!LABEL.test(String(record.approverLabel)) || !LABEL.test(String(record.firmLabel))) throw new Error("mandate_invalid");
  if (!LOWER_ID.test(String(record.namespaceId)) || !LOWER_ID.test(String(record.firmId))) throw new Error("mandate_invalid");
  if (!OPAQUE_ID.test(String(record.profileId)) || !OPAQUE_ID.test(String(record.playbookId))) throw new Error("mandate_invalid");
  if (!DATE.test(String(record.playbookVersion))) throw new Error("mandate_invalid");
  if (!ROLE.test(String(record.agentRole)) || !VERSION.test(String(record.agentVersion))) throw new Error("mandate_invalid");
  return {
    requesterId: String(record.requesterId),
    approverId: String(record.approverId),
    approverLabel: String(record.approverLabel),
    namespaceId: String(record.namespaceId),
    profileId: String(record.profileId),
    playbookId: String(record.playbookId),
    playbookVersion: String(record.playbookVersion),
    firmId: String(record.firmId),
    firmLabel: String(record.firmLabel),
    agentRole: String(record.agentRole),
    agentVersion: String(record.agentVersion),
    modelVersion: optionalModel(record.modelVersion),
    promptHash: optionalDigest(record.promptHash),
    outputHash: optionalDigest(record.outputHash),
  };
}

function toolsFor(policy: Policy, tool: string): string[] {
  if (!policy.tools[tool]) throw new Error("unknown_tool");
  return [tool];
}

function toIso(value: string): string {
  if (!value.endsWith("Z")) throw new Error("aap_time");
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error("aap_time");
  return new Date(parsed).toISOString();
}

function recordId(id: string): string {
  return `dr_${id.replace(/-/g, "")}`;
}

function receiptId(id: string): string {
  return `rc_${id.replace(/-/g, "")}`;
}

function approvalId(id: string): string {
  return `ap_${id.replace(/-/g, "").slice(0, 20)}`;
}

function permitId(agentId: string): string {
  const compact = `pm_${agentId.replace(/-/g, "")}`;
  if (!OPAQUE_ID.test(compact)) throw new Error("mandate_invalid");
  return compact;
}

function optionalModel(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !MODEL_REF.test(value)) throw new Error("mandate_invalid");
  return value;
}

function optionalDigest(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !DIGEST.test(value)) throw new Error("mandate_invalid");
  return value;
}

function plain(value: unknown, allowed: Set<string>, required: string[]): Record<string, unknown> {
  if (!isPlain(value)) throw new Error("aap_shape");
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new Error("aap_shape");
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) throw new Error("aap_shape");
  }
  return value;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
