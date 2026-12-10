import { actionHash, issueApproval } from "./approve.js";
import { evaluate } from "./gate.js";
import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
} from "./keys.js";
import { issuePermit } from "./permit.js";
import { loadProfile, parseNamespace, standingProfile, type GovernanceProfile, type Namespace } from "./continuity.js";
import { issueDecisionRecord, type DecisionRecordDoc } from "./decision-record.js";
import { loadPlaybook, type Playbook, type ToolRisk } from "./playbook.js";
import { parsePolicy } from "./policy.js";
import { issueReceipt, issueRevocationReceipt } from "./receipt.js";
import { issueRevocation } from "./revoke.js";
import { CASE_REF, LOWER_ID, ROLE } from "./shape.js";
import type { ActionCall, Approval, Permit, Policy, Receipt, ReceiptResult, Revocation } from "./types.js";

export interface ArgsSchema {
  required: string[];
  types?: Record<string, "string" | "boolean" | "number">;
}

export interface ToolDefinition {
  name: string;
  argsSchema: ArgsSchema;
  risk: ToolRisk;
  policyId: string;
}

export interface DecisionRecord {
  id: string;
  at: string;
  namespaceId: string;
  profileId: string;
  agentId: string;
  playbookId: string;
  tool: string;
  caseRef: string;
  outcome: string;
  reason: string;
  receiptId: string | null;
  forgottenAt: string | null;
  supersededAt: string | null;
  decisionRecordId: string | null;
}

export interface DecisionQuery {
  agentId?: string;
  playbookId?: string;
  caseRef?: string;
  recall?: "active" | "audit";
}

export interface InvokeInput {
  agentId: string;
  agentRole: string;
  agentVersion?: string;
  tool: string;
  args: Record<string, unknown>;
  now: string;
  unattended?: boolean;
  decision?: "approve" | "deny";
  priorApproval?: Approval;
  presence?: "software" | "passkey_stub" | "webauthn_local";
  risk?: ToolRisk;
  policyId?: string;
  namespaceId?: string;
  execute?: (args: Record<string, unknown>) => unknown;
}

export interface InvokeResult {
  status: "done" | "challenge" | "denied";
  reason: string;
  playbookId: string | null;
  receipt: Receipt | null;
  executed: boolean;
  output?: unknown;
  actionHash?: string;
}

export interface Gateway {
  namespace(): Namespace;
  profile(): GovernanceProfile;
  assignPlaybook(agentId: string, playbookId: string): {
    agentId: string;
    playbookId: string;
    playbookName: string;
    profileId: string;
    namespaceId: string;
  };
  assignments(): Array<{
    agentId: string;
    playbookId: string;
    playbookName: string;
    profileId: string;
    namespaceId: string;
  }>;
  revokeAgent(agentId: string, now: string): Revocation;
  invoke(input: InvokeInput): Promise<InvokeResult>;
  decisions(query?: DecisionQuery): DecisionRecord[];
  searchDecisions(query?: DecisionQuery): DecisionRecord[];
  forgetDecision(id: string, now: string): DecisionRecord;
  supersedeDecision(id: string, now: string): DecisionRecord;
  decisionDocs(): DecisionRecordDoc[];
  exportJson(): string;
  exportCsv(): string;
}

export interface ControlPlane {
  open(input: { namespace?: unknown; policy: unknown; playbook: unknown; profile?: unknown; firmId?: string; firmLabel?: string }): Gateway;
  get(namespaceId: string): Gateway | null;
  ids(): string[];
}

const ISSUED_AT = "2026-10-28T14:00:00.000Z";
const EXPIRES_AT = "2026-11-03T22:00:00.000Z";

export function createGateway(input: {
  policy: unknown;
  playbook: unknown;
  namespace?: unknown;
  profile?: unknown;
  firmId?: string;
  firmLabel?: string;
  allowPresenceStub?: boolean;
  issuedAt?: string;
  expiresAt?: string;
  taskClass?: string;
}): Gateway {
  const policy = parsePolicy(input.policy);
  const playbook = loadPlaybook(input.playbook);
  if (playbook.policyId !== policy.id) throw new Error("playbook_policy_mismatch");
  const namespace = parseNamespace(input.namespace ?? "ns_sample_desk");
  const profile = input.profile ? loadProfile(input.profile, namespace, playbook) : standingProfile(namespace, playbook);
  const firmId = input.firmId ?? "firm_sample_desk";
  const firmLabel = input.firmLabel ?? "Sample desk";
  const allowPresenceStub = input.allowPresenceStub === true;
  const issuedAt = input.issuedAt ?? ISSUED_AT;
  const expiresAt = input.expiresAt ?? EXPIRES_AT;
  const taskClass = input.taskClass;
  for (const tool of playbook.tools) {
    if (!tool.systemClass) continue;
    const rule = policy.tools[tool.name];
    const effectDecision = rule ? (rule.decision ?? policy.effects[rule.effect]) : undefined;
    if (!rule || effectDecision !== "require_approval") throw new Error("restricted_class_policy");
  }
  const assigned = new Map<string, string>();
  const permits = new Map<string, Permit>();
  const revocations: Revocation[] = [];
  const log: DecisionRecord[] = [];
  const docs: DecisionRecordDoc[] = [];
  let head: string | null = null;
  let presenceForNext: "software" | "passkey_stub" | "webauthn_local" | "unspecified" = "unspecified";
  let seq = 0;

  function permitFor(agentId: string, role: string): Permit {
    const existing = permits.get(agentId);
    if (existing) return existing;
    const permit = issuePermit(
      {
        id: `pm_${agentId.replace(/-/g, "_")}`,
        firmId,
        agentId,
        taskClass: taskClass ?? (role === "scout" ? "read" : "acat_status"),
        tools: playbook.tools.map((tool) => tool.name),
        issuedAt,
        expiresAt,
        privateKey: demoPrivateKey("firm"),
      },
      policy,
    );
    permits.set(agentId, permit);
    return permit;
  }

  function attach(receipt: Receipt): string {
    const doc = issueDecisionRecord({
      id: `dr_${seq++}`,
      receipt,
      namespaceId: namespace.id,
      profileId: profile.id,
      playbookId: playbook.id,
      playbookVersion: playbook.version,
      policyId: policy.id,
      policyVersion: policy.version,
      prevHash: head,
      revokeStatus: receipt.result === "revoked" ? "revoked" : "active",
      presence: presenceForNext,
      auditorPrivateKey: demoPrivateKey("auditor"),
    });
    docs.push(doc);
    head = doc.payloadHash;
    return doc.id;
  }

  function push(
    row: Omit<DecisionRecord, "id" | "namespaceId" | "profileId" | "forgottenAt" | "supersededAt" | "decisionRecordId"> & {
      decisionRecordId?: string | null;
    },
  ): DecisionRecord {
    const full: DecisionRecord = {
      ...row,
      id: `dl_${seq++}`,
      namespaceId: namespace.id,
      profileId: profile.id,
      forgottenAt: null,
      supersededAt: null,
      decisionRecordId: row.decisionRecordId ?? null,
    };
    log.push(full);
    return full;
  }

  function record(
    call: InvokeInput,
    playbookId: string,
    outcome: string,
    reason: string,
    receipt: Receipt | null,
    caseRef: string,
  ): void {
    push({
      at: call.now,
      agentId: call.agentId,
      playbookId,
      tool: call.tool,
      caseRef,
      outcome,
      reason,
      receiptId: receipt?.id ?? null,
      decisionRecordId: receipt ? attach(receipt) : null,
    });
  }

  function recall(query: DecisionQuery = {}): DecisionRecord[] {
    const mode = query.recall ?? "active";
    return log
      .filter((row) => {
        if (mode === "active" && (row.forgottenAt !== null || row.supersededAt !== null)) return false;
        if (query.agentId && row.agentId !== query.agentId) return false;
        if (query.playbookId && row.playbookId !== query.playbookId) return false;
        if (query.caseRef && row.caseRef !== query.caseRef) return false;
        return true;
      })
      .map((row) => ({ ...row }));
  }

  function mark(id: string, now: string, field: "forgottenAt" | "supersededAt", tool: string, outcome: string, reason: string): DecisionRecord {
    const row = log.find((entry) => entry.id === id);
    if (!row || row.namespaceId !== namespace.id) throw new Error("decision_missing");
    if (row[field] === null) {
      row[field] = now;
      push({
        at: now,
        agentId: row.agentId,
        playbookId: row.playbookId,
        tool,
        caseRef: row.caseRef,
        outcome,
        reason,
        receiptId: row.receiptId,
      });
    }
    return { ...row };
  }

  function denied(
    call: InvokeInput,
    playbookId: string | null,
    reason: string,
    permit: Permit | null,
    approval: Approval | null,
    result: ReceiptResult = "denied",
  ): InvokeResult {
    const caseRef = typeof call.args.caseRef === "string" ? call.args.caseRef : "";
    let receipt: Receipt | null = null;
    if (playbookId && permit && CASE_REF.test(caseRef)) {
      try {
        receipt = issueReceipt({
          id: `rc_gw_${seq++}`,
          policy,
          action: actionFor(call, permit.id, firmId, firmLabel),
          permit,
          approval,
          revocations,
          approverKeys: demoApproverKeys(),
          now: call.now,
          result,
          prevHash: null,
          synthetic: true,
          caseRef,
          auditorPrivateKey: demoPrivateKey("auditor"),
        });
      } catch {
        receipt = null;
      }
    }
    if (playbookId) record(call, playbookId, result === "escalated" ? "escalated" : "denied", reason, receipt, caseRef || "NONE");
    return { status: "denied", reason, playbookId, receipt, executed: false };
  }

  return {
    namespace: () => ({ ...namespace }),
    profile: () => ({ ...profile, approverIds: [...profile.approverIds], risks: { ...profile.risks } }),
    assignPlaybook(agentId, playbookId) {
      if (!LOWER_ID.test(agentId)) throw new Error("agent_invalid");
      if (playbookId !== playbook.id || playbookId !== profile.playbookId) throw new Error("playbook_unknown");
      assigned.set(agentId, playbookId);
      const role = agentId.startsWith("scout") ? "scout" : "drafter";
      permitFor(agentId, role);
      push({
        at: issuedAt,
        agentId,
        playbookId,
        tool: "assign_playbook",
        caseRef: "PLAY-BOOK",
        outcome: "assigned",
        reason: "playbook_reused",
        receiptId: null,
      });
      return { agentId, playbookId, playbookName: playbook.name, profileId: profile.id, namespaceId: namespace.id };
    },
    assignments() {
      return [...assigned.entries()].map(([agentId, playbookId]) => ({
        agentId,
        playbookId,
        playbookName: playbook.name,
        profileId: profile.id,
        namespaceId: namespace.id,
      }));
    },
    revokeAgent(agentId, now) {
      const permit = permits.get(agentId);
      if (!permit) throw new Error("permit_missing");
      const revocation = issueRevocation({
        id: `rv_${agentId.replace(/-/g, "_")}_${seq++}`,
        targetType: "agent",
        targetId: agentId,
        firmId,
        reason: "operator_revoke",
        revokedAt: now,
        privateKey: demoPrivateKey("firm"),
      });
      revocations.push(revocation);
      const receipt = issueRevocationReceipt({
        id: `rc_rv_${seq++}`,
        revocation,
        permit,
        action: {
          firmId,
          firmLabel,
          agentId,
          agentRole: agentId.startsWith("scout") ? "scout" : "drafter",
          agentVersion: "v1.4",
          permitId: permit.id,
          tool: "read_case",
          args: { caseRef: "REVOKE-DEMO" },
        },
        prevHash: null,
        synthetic: true,
        caseRef: "REVOKE-DEMO",
        now,
        auditorPrivateKey: demoPrivateKey("auditor"),
      });
      push({
        at: now,
        agentId,
        playbookId: assigned.get(agentId) ?? playbook.id,
        tool: "revoke",
        caseRef: "REVOKE-DEMO",
        outcome: "revoked",
        reason: "agent_revoked",
        receiptId: receipt.id,
        decisionRecordId: attach(receipt),
      });
      return revocation;
    },
    async invoke(call) {
      if (call.namespaceId && call.namespaceId !== namespace.id) {
        return { status: "denied", reason: "namespace_mismatch", playbookId: null, receipt: null, executed: false };
      }
      const playbookId = assigned.get(call.agentId) ?? null;
      if (!playbookId) {
        return { status: "denied", reason: "playbook_required", playbookId: null, receipt: null, executed: false };
      }
      if (!ROLE.test(call.agentRole) || !LOWER_ID.test(call.agentId)) {
        return denied(call, playbookId, "identity_invalid", null, null);
      }
      const spec = playbook.tools.find((tool) => tool.name === call.tool);
      if (!spec) return denied(call, playbookId, "tool_not_in_playbook", permits.get(call.agentId) ?? null, null);
      if (call.risk && call.risk !== spec.risk) return denied(call, playbookId, "risk_mismatch", null, null);
      if (call.policyId && call.policyId !== policy.id) return denied(call, playbookId, "policy_mismatch", null, null);
      const caseRef = call.args.caseRef;
      if (typeof caseRef !== "string" || !CASE_REF.test(caseRef)) {
        return denied(call, playbookId, "args_invalid", null, null);
      }
      const permit = permitFor(call.agentId, call.agentRole);
      const action = actionFor(call, permit.id, firmId, firmLabel);
      const hashed = actionHash(action);
      const systemClass = spec.systemClass;
      const base = {
        now: call.now,
        policy,
        permit,
        action,
        revocations,
        approverKeys: demoApproverKeys(),
        systemClass,
      };
      const first = evaluate(base);
      if (first.reason === "agent_revoked" || first.reason === "permit_revoked") {
        return denied(call, playbookId, first.reason, permit, null);
      }
      if (first.outcome === "escalate") return denied(call, playbookId, first.reason, permit, null, "escalated");
      if (
        first.outcome === "deny" &&
        first.reason !== "approval_missing" &&
        first.reason !== "restricted_class_approval_missing"
      ) {
        return denied(call, playbookId, first.reason, permit, null);
      }
      if (first.outcome === "allow" && first.reason === "standing_policy") {
        presenceForNext = "unspecified";
        return finishAllow(push, call, playbookId, policy, permit, null, revocations, "recorded", firmLabel, () => seq++, attach);
      }
      if (systemClass && !call.decision && !call.priorApproval) {
        return denied(call, playbookId, "restricted_class_approval_missing", permit, null);
      }
      if (call.unattended) return denied(call, playbookId, "unattended_denied", permit, null);
      if (spec.risk === "high" && call.decision === "approve") {
        const stub = allowPresenceStub && call.presence === "passkey_stub";
        if (call.presence !== "webauthn_local" && !stub) {
          presenceForNext = "software";
          return denied(call, playbookId, "presence_required", permit, null);
        }
      }
      presenceForNext = call.presence === "webauthn_local" || (allowPresenceStub && call.presence === "passkey_stub") ? call.presence : "software";
      if (!call.decision && !call.priorApproval) {
        return { status: "challenge", reason: "needs_human", playbookId, receipt: null, executed: false, actionHash: hashed };
      }
      const approval =
        call.priorApproval ??
        issueApproval({
          id: `ap_${call.agentId.replace(/-/g, "_")}_${seq++}`,
          action,
          permit,
          approverId: DEMO_APPROVER_ID,
          approverLabel: DEMO_APPROVER_LABEL,
          decision: call.decision ?? "approve",
          decidedAt: shift(call.now, -10_000),
          approvalWindowSeconds: policy.approvalWindowSeconds,
          privateKey: demoPrivateKey("approver"),
        });
      const second = evaluate({ ...base, approval });
      if (second.outcome !== "allow") return denied(call, playbookId, second.reason, permit, approval);
      const effect = policy.tools[call.tool]?.effect;
      const result = effect === "close" ? "would_have_closed" : "would_have_sent";
      return finishAllow(push, call, playbookId, policy, permit, approval, revocations, result, firmLabel, () => seq++, attach);
    },
    decisions: recall,
    searchDecisions: recall,
    forgetDecision(id, now) {
      return mark(id, now, "forgottenAt", "forget_decision", "forgotten", "soft_forget");
    },
    supersedeDecision(id, now) {
      return mark(id, now, "supersededAt", "supersede_decision", "superseded", "policy_change");
    },
    decisionDocs: () => docs.map((doc) => ({ ...doc })),
    exportJson() {
      return `${JSON.stringify({ namespaceId: namespace.id, profileId: profile.id, playbookId: playbook.id, playbookName: playbook.name, entries: log, decisionRecords: docs }, null, 2)}\n`;
    },
    exportCsv() {
      const header = ["at", "agentId", "playbookId", "tool", "caseRef", "outcome", "reason", "receiptId", "id", "namespaceId", "profileId", "forgottenAt", "supersededAt", "decisionRecordId"];
      const lines = [header.join(",")];
      for (const row of log) {
        lines.push(header.map((key) => csv(String(row[key as keyof DecisionRecord] ?? ""))).join(","));
      }
      return `${lines.join("\n")}\n`;
    },
  };
}

export function wrapTool(definition: ToolDefinition, gateway: Gateway) {
  return {
    definition,
    invoke(input: Omit<InvokeInput, "tool" | "risk" | "policyId">) {
      if (!schemaOk(definition.argsSchema, input.args)) {
        return Promise.resolve({
          status: "denied" as const,
          reason: "args_invalid",
          playbookId: null,
          receipt: null,
          executed: false,
        });
      }
      return gateway.invoke({
        ...input,
        tool: definition.name,
        risk: definition.risk,
        policyId: definition.policyId,
      });
    },
  };
}

function schemaOk(schema: ArgsSchema, args: Record<string, unknown>): boolean {
  if (!schema.required.includes("caseRef")) return false;
  for (const key of schema.required) {
    if (!Object.hasOwn(args, key)) return false;
    const expected = schema.types?.[key];
    if (expected && typeof args[key] !== expected) return false;
  }
  return typeof args.caseRef === "string" && CASE_REF.test(args.caseRef);
}

function actionFor(call: InvokeInput, permitId: string, firmId: string, firmLabel: string): ActionCall {
  return {
    firmId,
    firmLabel,
    agentId: call.agentId,
    agentRole: call.agentRole,
    agentVersion: call.agentVersion ?? "v1.4",
    permitId,
    tool: call.tool,
    args: call.args,
  };
}

async function finishAllow(
  push: (
    row: Omit<DecisionRecord, "id" | "namespaceId" | "profileId" | "forgottenAt" | "supersededAt" | "decisionRecordId"> & {
      decisionRecordId?: string | null;
    },
  ) => DecisionRecord,
  call: InvokeInput,
  playbookId: string,
  policy: Policy,
  permit: Permit,
  approval: Approval | null,
  revocations: Revocation[],
  result: "recorded" | "would_have_sent" | "would_have_closed",
  firmLabel: string,
  nextId: () => number,
  onReceipt: (receipt: Receipt) => string,
): Promise<InvokeResult> {
  let output: unknown;
  try {
    output = call.execute ? await call.execute(call.args) : undefined;
  } catch {
    return {
      status: "denied",
      reason: "execute_failed",
      playbookId,
      receipt: null,
      executed: false,
    };
  }
  const caseRef = String(call.args.caseRef);
  const receipt = issueReceipt({
    id: `rc_gw_${nextId()}`,
    policy,
    action: actionFor(call, permit.id, permit.firmId, firmLabel),
    permit,
    approval,
    revocations,
    approverKeys: demoApproverKeys(),
    now: call.now,
    result,
    prevHash: null,
    synthetic: true,
    caseRef,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  push({
    at: call.now,
    agentId: call.agentId,
    playbookId,
    tool: call.tool,
    caseRef,
    outcome: result,
    reason: result === "recorded" ? "standing_policy" : "approved",
    receiptId: receipt.id,
    decisionRecordId: onReceipt(receipt),
  });
  return { status: "done", reason: "approved", playbookId, receipt, executed: true, output };
}

function shift(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

function csv(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function createControlPlane(): ControlPlane {
  const desks = new Map<string, Gateway>();
  return {
    open(input) {
      const namespace = parseNamespace(input.namespace ?? "ns_sample_desk");
      const existing = desks.get(namespace.id);
      if (existing) return existing;
      const gateway = createGateway({ ...input, namespace });
      desks.set(namespace.id, gateway);
      return gateway;
    },
    get(namespaceId) {
      return desks.get(namespaceId) ?? null;
    },
    ids() {
      return [...desks.keys()];
    },
  };
}

export type { GovernanceProfile, Namespace, Playbook };
