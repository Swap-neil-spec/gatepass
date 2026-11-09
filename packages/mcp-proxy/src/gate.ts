import { randomBytes } from "node:crypto";
import {
  actionHash,
  canonical,
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
  digest,
  evaluate,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  parsePolicy,
  revokeDecisionRecord,
  safeEqual,
  verifyDecisionRecord,
  type DecisionRecordDoc,
  type Permit,
} from "@gatepass/kit";
import { briefFor, recordVerdict, type RoleBrief } from "./brief.js";
import { verifyUrls } from "./link.js";
import {
  AGENT_ID,
  DEFAULT_RISKY_TOOLS,
  FIRM_ID,
  FIRM_LABEL,
  NAMESPACE_ID,
  PLAYBOOK_ID,
  POLICY_ID,
  PROFILE_ID,
} from "./names.js";
import { policyDocument, toolNameOk } from "./policy.js";

const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const CLOCK = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const REF_KEYS = ["caseRef", "orderRef", "transferRef", "reference"] as const;

const MAX_ARGS_CHARS = 8_192;
const APPROVAL_WINDOW_MS = 300_000;

export interface ProxyGateOptions {
  riskyTools?: readonly string[];
  quietTools?: readonly string[];
  defaultDeny?: boolean;
  agentId?: string;
  firmId?: string;
  firmLabel?: string;
}

export interface ReviewInput {
  tool: string;
  args: Record<string, unknown>;
  now: string;
  decision?: "approve" | "deny";
  actionHash?: string;
  nonce?: string;
}

export interface ReviewResult {
  status: "challenge" | "approved" | "denied";
  reason: string;
  message: string;
  record: DecisionRecordDoc | null;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
  forwardArgs: Record<string, unknown> | null;
  actionHash: string | null;
  nonce: string | null;
  argsText: string | null;
}

export interface HoldResult {
  ok: boolean;
  message: string;
  record: DecisionRecordDoc | null;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
}

interface BoundArgs {
  bound: Record<string, unknown>;
  caseRef: string;
}

export interface ProxyGate {
  risky(tool: string): boolean;
  review(input: ReviewInput): ReviewResult;
  hold(record: unknown, now: string): HoldResult;
}

export function createProxyGate(options: ProxyGateOptions = {}): ProxyGate {
  const riskyTools = new Set(options.riskyTools ?? DEFAULT_RISKY_TOOLS);
  const quietTools = new Set(options.quietTools ?? []);
  const defaultDeny = options.defaultDeny === true;
  const open = new Map<string, { nonce: string; expiresAt: number }>();
  const used = new Set<string>();
  const agentId = options.agentId ?? AGENT_ID;
  const firmId = options.firmId ?? FIRM_ID;
  const firmLabel = options.firmLabel ?? FIRM_LABEL;
  let head: string | null = null;
  let seq = 1;
  const permits = new Map<string, Permit>();

  function nextId(prefix: string): string {
    const id = `${prefix}_${seq}`;
    seq += 1;
    return id;
  }

  function risky(tool: string): boolean {
    if (quietTools.has(tool)) return false;
    if (defaultDeny) return true;
    return riskyTools.has(tool);
  }

  function review(input: ReviewInput): ReviewResult {
    try {
      return reviewInner(input);
    } catch {
      return plain("denied", "gate_error", "The gate could not sign this call. The tool was not run.");
    }
  }

  function reviewInner(input: ReviewInput): ReviewResult {
    if (!CLOCK.test(input.now)) {
      return plain("denied", "clock_invalid", "The clock value is not UTC ISO-8601 with milliseconds. The tool was not run.");
    }
    let encoded = "";
    try {
      encoded = JSON.stringify(input.args);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }
    if (encoded.length > MAX_ARGS_CHARS) {
      return plain("denied", "too_large", "These arguments are too large. The tool was not run.");
    }
    if (!toolNameOk(input.tool)) {
      return plain(
        "denied",
        "tool_name",
        "This tool name cannot be recorded. Use letters, digits, and underscores, 2 to 64 characters. The tool was not run.",
      );
    }
    let bound: BoundArgs;
    try {
      bound = bindArgs(input.tool, input.args);
      canonical(bound.bound);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }
    const day = input.now.slice(0, 10);
    const document = policyDocument(input.tool, risky(input.tool), day);
    const policy = parsePolicy(document);
    const permit = permitFor(input.tool, input.now, policy);
    const action = {
      firmId,
      firmLabel,
      agentId,
      agentRole: "agent",
      agentVersion: "v1.0",
      permitId: permit.id,
      tool: input.tool,
      args: bound.bound,
    };
    let hashed = "";
    try {
      hashed = actionHash(action);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }

    if (!risky(input.tool)) {
      const standing = evaluate({ now: input.now, policy, permit, action, approverKeys: demoApproverKeys() });
      if (standing.outcome !== "allow") {
        return signed(input, bound, permit, action, policy, null, "denied", "denied", standing.reason, false);
      }
      return signed(input, bound, permit, action, policy, null, "recorded", "approved", "standing_policy", true, hashed);
    }

    if (!input.decision) {
      const nonce = randomBytes(16).toString("hex");
      open.set(hashed, { nonce, expiresAt: Date.parse(input.now) + APPROVAL_WINDOW_MS });
      return {
        status: "challenge",
        reason: "needs_human",
        message: `Needs a person. ${input.tool} was not run. Call it again with the same arguments, gatepassDecision set to approve or deny, gatepassActionHash set to ${hashed}, and gatepassNonce set to ${nonce}.`,
        record: null,
        brief: null,
        verifyUrl: null,
        localUrl: null,
        forwardArgs: null,
        actionHash: hashed,
        nonce,
        argsText: JSON.stringify(bound.bound),
      };
    }

    if (!input.actionHash || !safeEqual(input.actionHash, hashed)) {
      const denied = signed(input, bound, permit, action, policy, null, "denied", "denied", "args_mismatch", false, hashed);
      return {
        ...denied,
        reason: "args_mismatch",
        message: `The approval hash does not match these arguments. ${input.tool} was not run. Record ${denied.record?.id ?? "none"}.`,
      };
    }
    const pending = open.get(hashed);
    if (!pending) {
      const reason = used.has(hashed) ? "replay" : "no_challenge";
      const why = reason === "replay"
        ? "That approval was already used. The tool was not run."
        : "Approve only a challenge this process just issued. The tool was not run.";
      return plain("denied", reason, why);
    }
    if (!input.nonce || !safeEqual(input.nonce, pending.nonce)) {
      return plain("denied", "nonce", "The approval nonce does not match this challenge. The tool was not run.");
    }
    if (Date.parse(input.now) >= pending.expiresAt) {
      open.delete(hashed);
      return plain("denied", "expired", "That approval expired. Start again and approve within 5 minutes. The tool was not run.");
    }
    open.delete(hashed);
    used.add(hashed);

    const approval = issueApproval({
      id: nextId("ap"),
      action,
      permit,
      approverId: DEMO_APPROVER_ID,
      approverLabel: DEMO_APPROVER_LABEL,
      decision: input.decision,
      decidedAt: shift(input.now, -10_000),
      approvalWindowSeconds: policy.approvalWindowSeconds,
      privateKey: demoPrivateKey("approver"),
    });
    const decided = evaluate({ now: input.now, policy, permit, action, approval, approverKeys: demoApproverKeys() });
    if (decided.outcome === "escalate") {
      return signed(input, bound, permit, action, policy, null, "escalated", "denied", decided.reason, false, hashed);
    }
    if (decided.outcome !== "allow") {
      return signed(input, bound, permit, action, policy, approval, "denied", "denied", input.decision === "deny" ? "denied" : decided.reason, false, hashed);
    }
    return signed(input, bound, permit, action, policy, approval, "would_have_sent", "approved", "approved", true, hashed);
  }

  function signed(
    input: ReviewInput,
    bound: BoundArgs,
    permit: Permit,
    action: {
      firmId: string;
      firmLabel: string;
      agentId: string;
      agentRole: string;
      agentVersion: string;
      permitId: string;
      tool: string;
      args: Record<string, unknown>;
    },
    policy: ReturnType<typeof parsePolicy>,
    approval: ReturnType<typeof issueApproval> | null,
    result: "recorded" | "would_have_sent" | "denied" | "escalated",
    status: "approved" | "denied",
    reason: string,
    forward: boolean,
    hashed: string | null = null,
  ): ReviewResult {
    const receipt = issueReceipt({
      id: nextId("rc"),
      policy,
      action,
      permit,
      approval,
      approverKeys: demoApproverKeys(),
      now: input.now,
      result,
      prevHash: null,
      synthetic: true,
      caseRef: bound.caseRef,
      auditorPrivateKey: demoPrivateKey("auditor"),
    });
    const record = issueDecisionRecord({
      id: nextId("dr"),
      receipt,
      namespaceId: NAMESPACE_ID,
      profileId: PROFILE_ID,
      playbookId: PLAYBOOK_ID,
      playbookVersion: input.now.slice(0, 10),
      policyId: POLICY_ID,
      policyVersion: input.now.slice(0, 10),
      prevHash: head,
      presence: result === "would_have_sent" ? "software" : "unspecified",
      auditorPrivateKey: demoPrivateKey("auditor"),
    });
    head = record.payloadHash;
    const urls = verifyUrls(JSON.stringify(record));
    const verb = status === "approved" ? (result === "recorded" ? "Recorded" : "Approved") : "Denied";
    const ran = forward ? "Forwarded." : "The tool was not run.";
    return {
      status,
      reason,
      message: `${verb}. ${input.tool}. ${ran} Record ${record.id}. Result ${record.result}.`,
      record,
      brief: briefFor(record),
      verifyUrl: urls.publicUrl,
      localUrl: urls.localUrl,
      forwardArgs: forward ? stripGatepass(input.args) : null,
      actionHash: hashed,
      nonce: null,
      argsText: JSON.stringify(bound.bound),
    };
  }

  function permitFor(tool: string, now: string, policy: ReturnType<typeof parsePolicy>): Permit {
    const key = `${agentId}:${tool}:${now.slice(0, 10)}`;
    const existing = permits.get(key);
    if (existing && Date.parse(now) < Date.parse(existing.expiresAt)) return existing;
    const permit = issuePermit(
      {
        id: nextId("pm"),
        firmId,
        agentId,
        taskClass: "tool_call",
        tools: [tool],
        issuedAt: shift(now, -60_000),
        expiresAt: shift(now, 24 * 60 * 60 * 1000),
        privateKey: demoPrivateKey("firm"),
      },
      policy,
    );
    permits.set(key, permit);
    return permit;
  }

  function hold(record: unknown, now: string): HoldResult {
    if (recordVerdict(record) !== "Valid") {
      return {
        ok: false,
        message: "Hold only runs on a Valid record. This record was not changed.",
        record: null,
        brief: null,
        verifyUrl: null,
        localUrl: null,
      };
    }
    if (!CLOCK.test(now)) {
      return {
        ok: false,
        message: "The clock value is not UTC ISO-8601 with milliseconds. This record was not changed.",
        record: null,
        brief: null,
        verifyUrl: null,
        localUrl: null,
      };
    }
    const prior = verifyDecisionRecord(record);
    if (!prior.ok || !prior.record) {
      return {
        ok: false,
        message: "Hold only runs on a Valid record. This record was not changed.",
        record: null,
        brief: null,
        verifyUrl: null,
        localUrl: null,
      };
    }
    const revoked = revokeDecisionRecord({
      id: nextId("dr"),
      prior: prior.record,
      at: now,
      auditorPrivateKey: demoPrivateKey("auditor"),
    });
    if (head === prior.record.payloadHash) head = revoked.payloadHash;
    const urls = verifyUrls(JSON.stringify(revoked));
    return {
      ok: true,
      message: `Held. ${revoked.id} revokes ${prior.record.id}. The earlier signature still checks. The authority does not stand.`,
      record: revoked,
      brief: briefFor(revoked),
      verifyUrl: urls.publicUrl,
      localUrl: urls.localUrl,
    };
  }

  return { risky, review, hold };
}

export function formatNote(parts: {
  message: string;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
}): string {
  const lines = [parts.message];
  if (parts.brief) lines.push(parts.brief.ops, parts.brief.engineer, parts.brief.approver);
  if (parts.verifyUrl) lines.push(`Verify: ${parts.verifyUrl}`);
  if (parts.localUrl) lines.push(`Local: ${parts.localUrl}`);
  return lines.join("\n");
}

/** Stderr form. Argument values, nonces, and action hashes are not written. */
export function formatLog(parts: {
  message: string;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
}): string {
  return formatNote(parts)
    .replace(/gatepassNonce set to [0-9a-f]{32}/g, "gatepassNonce set to [redacted]")
    .replace(/gatepassActionHash set to sha256:[0-9a-f]{64}/g, "gatepassActionHash set to [redacted]")
    .replace(/sha256:[0-9a-f]{64}/g, "sha256:[redacted]");
}

function plain(status: "denied", reason: string, message: string): ReviewResult {
  return {
    status,
    reason,
    message,
    record: null,
    brief: null,
    verifyUrl: null,
    localUrl: null,
    forwardArgs: null,
    actionHash: null,
    nonce: null,
    argsText: null,
  };
}

function stripGatepass(args: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (key.startsWith("gatepass")) continue;
    clean[key] = value;
  }
  return clean;
}

function bindArgs(tool: string, args: Record<string, unknown>): BoundArgs {
  for (const key of REF_KEYS) {
    const value = args[key];
    if (typeof value === "string" && CASE_REF.test(value)) {
      if (key === "caseRef") return { bound: args, caseRef: value };
      return { bound: { ...args, caseRef: value }, caseRef: value };
    }
  }
  const hex = digest(canonical({ tool, args })).slice(7, 15).toUpperCase();
  const caseRef = `GP-${hex}`;
  return { bound: { ...args, caseRef }, caseRef };
}

function shift(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}
