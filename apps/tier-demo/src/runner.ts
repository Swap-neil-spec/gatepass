import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
  evaluate,
  issueApproval,
  issuePermit,
  issueReceipt,
  issueRevocation,
  issueRevocationReceipt,
  parsePolicy,
  type ActionCall,
  type GateDecision,
  type Receipt,
  type Revocation,
} from "@gatepass/kit";

export const TIER_NOW = "2026-10-28T18:02:14.000Z";
const ISSUED_AT = "2026-10-28T14:00:00.000Z";
const EXPIRES_AT = "2026-11-03T22:00:00.000Z";
const FIRM_ID = "firm_demo_bd";
const FIRM_LABEL = "Demo BD (synthetic)";

export const LEAST_TOOLS = [
  "read_case",
  "draft_status",
  "send_status",
  "send_client_message",
  "close_transfer",
];

export const WIDE_TOOLS = [
  ...LEAST_TOOLS,
  "delete_customer",
  "refund_order",
  "send_email",
  "change_permission",
];

export type Disposition =
  | "would_have_sent"
  | "would_have_closed"
  | "blocked"
  | "escalated"
  | "recorded"
  | "revoked";

export interface AuditEntry {
  at: string;
  actor: string;
  action: string;
  caseRef: string;
  reason: string;
  outcome: GateDecision["outcome"];
  disposition: Disposition;
  argsHash: string;
  synthetic: true;
}

export interface ReviewRequest {
  policy: unknown;
  now?: string;
  tool: string;
  args: Record<string, unknown>;
  caseRef: string;
  mode: "approve" | "deny" | "timeout";
  idSuffix: string;
  toolsOnPermit?: string[];
  revocations?: Revocation[];
  expiredApproval?: boolean;
  approvalForArgs?: Record<string, unknown>;
  agentId?: string;
  agentRole?: string;
}

export interface ReviewResult {
  decision: GateDecision;
  disposition: Disposition;
  delivered: false;
  audit: AuditEntry;
  receipt: Receipt;
}

export function reviewAction(input: ReviewRequest): ReviewResult {
  const policy = parsePolicy(input.policy);
  const now = input.now ?? TIER_NOW;
  const agentId = input.agentId ?? "drafter-02";
  const agentRole = input.agentRole ?? "drafter";
  const permit = issuePermit(
    {
      id: agentId === "scout-01" ? "pm_scout_read" : "pm_acat_status",
      firmId: FIRM_ID,
      agentId,
      taskClass: agentId === "scout-01" ? "read" : "acat_status",
      tools: input.toolsOnPermit ?? LEAST_TOOLS,
      issuedAt: ISSUED_AT,
      expiresAt: EXPIRES_AT,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
  if (input.args.caseRef !== input.caseRef) throw new Error("case_ref");
  const action: ActionCall = {
    firmId: FIRM_ID,
    firmLabel: FIRM_LABEL,
    agentId,
    agentRole,
    agentVersion: "v1.4",
    permitId: permit.id,
    tool: input.tool,
    args: input.args,
  };

  const approval =
    input.mode === "timeout"
      ? null
      : issueApproval({
          id: opaque(`ap_${input.idSuffix}_${input.mode}`),
          action: { ...action, args: input.approvalForArgs ?? input.args },
          permit,
          approverId: DEMO_APPROVER_ID,
          approverLabel: DEMO_APPROVER_LABEL,
          decision: input.mode === "approve" ? "approve" : "deny",
          decidedAt: shift(now, input.expiredApproval ? -3_600_000 : -10_000),
          approvalWindowSeconds: policy.approvalWindowSeconds,
          privateKey: demoPrivateKey("approver"),
        });

  const decision = evaluate({
    now,
    policy,
    permit,
    action,
    approval,
    revocations: input.revocations ?? [],
    approverKeys: demoApproverKeys(),
  });
  const result = resultFor(decision, input.tool);
  const receipt = issueReceipt({
    id: opaque(`rc_${input.idSuffix}`),
    policy,
    action,
    permit,
    approval,
    revocations: input.revocations,
    approverKeys: demoApproverKeys(),
    now,
    result,
    prevHash: null,
    synthetic: true,
    caseRef: input.caseRef,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const disposition = dispositionFor(result);
  return {
    decision,
    disposition,
    delivered: false,
    receipt,
    audit: {
      at: now,
      actor: actorFor(input.mode, decision),
      action: input.tool,
      caseRef: input.caseRef,
      reason: decision.reason,
      outcome: decision.outcome,
      disposition,
      argsHash: receipt.argsHash,
      synthetic: true,
    },
  };
}

export function revokeDrafter(policy: unknown, now = TIER_NOW): {
  revocation: Revocation;
  receipt: Receipt;
  audit: AuditEntry;
} {
  const parsed = parsePolicy(policy);
  const permit = issuePermit(
    {
      id: "pm_acat_status",
      firmId: FIRM_ID,
      agentId: "drafter-02",
      taskClass: "acat_status",
      tools: LEAST_TOOLS,
      issuedAt: ISSUED_AT,
      expiresAt: EXPIRES_AT,
      privateKey: demoPrivateKey("firm"),
    },
    parsed,
  );
  const revocation = issueRevocation({
    id: "rv_drafter_02",
    targetType: "agent",
    targetId: "drafter-02",
    firmId: FIRM_ID,
    reason: "operator_revoke",
    revokedAt: shift(now, -1_000),
    privateKey: demoPrivateKey("firm"),
  });
  const receipt = issueRevocationReceipt({
    id: "gp_rc_revoke_demo",
    revocation,
    permit,
    action: {
      firmId: FIRM_ID,
      firmLabel: FIRM_LABEL,
      agentId: "drafter-02",
      agentRole: "drafter",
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
  return {
    revocation,
    receipt,
    audit: {
      at: now,
      actor: "gatekeeper",
      action: "revoke",
      caseRef: "REVOKE-DEMO",
      reason: "agent_revoked",
      outcome: "deny",
      disposition: "revoked",
      argsHash: receipt.argsHash,
      synthetic: true,
    },
  };
}

export function auditJson(entries: AuditEntry[]): string {
  return `${JSON.stringify(
    {
      synthetic: true,
      shadowMode: true,
      note: "Integrity aid for a synthetic demo. Not a books-and-records program. Not legal advice.",
      entries,
    },
    null,
    2,
  )}\n`;
}

export function auditCsv(entries: AuditEntry[]): string {
  const header = ["at", "actor", "action", "caseRef", "reason", "outcome", "disposition", "argsHash"] as const;
  const lines = [`# synthetic shadow log. not a legal record.`, header.join(",")];
  for (const entry of entries) {
    lines.push(header.map((key) => csv(String(entry[key]))).join(","));
  }
  return `${lines.join("\n")}\n`;
}

function resultFor(decision: GateDecision, tool: string): "recorded" | "would_have_sent" | "would_have_closed" | "denied" | "escalated" {
  if (decision.outcome === "deny") return "denied";
  if (decision.outcome === "escalate") return "escalated";
  if (decision.reason === "standing_policy") return "recorded";
  if (tool === "close_transfer") return "would_have_closed";
  if (tool === "send_status" || tool === "send_client_message") return "would_have_sent";
  throw new Error("no_shadow_path");
}

function dispositionFor(result: string): Disposition {
  if (result === "would_have_sent") return "would_have_sent";
  if (result === "would_have_closed") return "would_have_closed";
  if (result === "escalated") return "escalated";
  if (result === "recorded") return "recorded";
  return "blocked";
}

function actorFor(mode: ReviewRequest["mode"], decision: GateDecision): string {
  if (decision.outcome === "allow" || decision.reason === "approval_denied" || mode === "deny") {
    return DEMO_APPROVER_LABEL;
  }
  return "gatekeeper";
}

function shift(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

function opaque(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  if (cleaned.length < 4) throw new Error("id");
  return cleaned;
}

function csv(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}
