import { actionHash, verifyApproval } from "./approve.js";
import { safeEqual } from "./crypto.js";
import { findAdvice, parsePolicy } from "./policy.js";
import { verifyPermit } from "./permit.js";
import { isRestrictedSystemClass } from "./restricted.js";
import { verifyRevocation } from "./revoke.js";
import { LABEL, LOWER_ID, ROLE, VERSION, isPlainObject, parseTime } from "./shape.js";
import type { ActionCall, EvaluateInput, GateDecision, Policy } from "./types.js";

export function evaluate(input: EvaluateInput): GateDecision {
  const actionHashValue = safeActionHash(input.action);
  let policy: Policy;
  try {
    policy = parsePolicy(input.policy);
  } catch {
    return decision("deny", "policy_invalid", "unparsed", actionHashValue);
  }
  const deny = (reason: string, ruleId?: string) => decision("deny", reason, policy.id, actionHashValue, ruleId);

  const now = parseTime(input.now);
  if (now === null) return deny("clock_invalid");
  if (!isPlainObject(input.action.args)) return deny("args_invalid");

  try {
    actionHash(input.action);
  } catch {
    return deny("args_invalid");
  }

  if (!identityOk(input.action)) return deny("identity_invalid");

  const toolRule = policy.tools[input.action.tool];
  if (!toolRule) return deny("unknown_tool");
  const effectDecision = toolRule.decision ?? policy.effects[toolRule.effect];
  if (effectDecision === "deny") return deny("forbidden_tool", input.action.tool);

  const permit = input.permit;
  if (!permit) return deny("missing_permit");
  if (!verifyPermit(permit)) return deny("permit_signature_invalid");
  if (permit.firmId !== input.action.firmId) return deny("firm_mismatch");
  if (permit.agentId !== input.action.agentId) return deny("agent_mismatch");
  if (permit.id !== input.action.permitId) return deny("permit_mismatch");

  const issued = parseTime(permit.issuedAt);
  const expires = parseTime(permit.expiresAt);
  if (issued === null || expires === null || expires <= issued) return deny("permit_time_invalid");
  if (now < issued) return deny("permit_not_yet_valid");
  if (now >= expires) return deny("permit_expired");
  if (permit.taskClass === "*" || permit.tools.length === 0) return deny("ambiguous_scope");
  if (permit.tools.some((tool) => tool === "*" || !policy.tools[tool])) return deny("ambiguous_scope");
  if (!permit.tools.includes(input.action.tool)) return deny("tool_not_permitted");

  const revocationDenial = checkRevocations(input, permit.publicKey, permit.firmId, permit.id, now);
  if (revocationDenial) return deny(revocationDenial);

  if (policy.advice.appliesTo.includes(toolRule.effect)) {
    try {
      const hit = findAdvice(input.action.args, policy.advice.phrases);
      if (hit) return decision("escalate", "advice_language", policy.id, actionHashValue, hit);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === "advice_unbounded") return decision("escalate", "advice_unbounded", policy.id, actionHashValue);
      return deny("args_invalid");
    }
  }

  if (input.action.tool === policy.closeConfirmation.tool) {
    const field = policy.closeConfirmation.field;
    if (!Object.hasOwn(input.action.args, field)) return deny("confirmation_missing", field);
    if (input.action.args[field] !== true) return deny("confirmation_invalid", field);
  }

  if (input.systemClass !== undefined && !isRestrictedSystemClass(input.systemClass)) {
    return deny("restricted_class_invalid");
  }
  const restricted = input.systemClass !== undefined;
  if (effectDecision === "standing" && !restricted) {
    return decision("allow", "standing_policy", policy.id, actionHashValue, input.action.tool);
  }
  if (effectDecision !== "require_approval" && !(effectDecision === "standing" && restricted)) {
    return deny("ambiguous_scope");
  }

  const approval = input.approval ?? null;
  if (!approval) return deny(restricted ? "restricted_class_approval_missing" : "approval_missing");
  if (!verifyApproval(approval)) return deny("approval_signature_invalid");
  if (!approval.approverId || !approval.approverLabel.trim()) return deny("approver_missing");

  const directory = input.approverKeys ?? {};
  const expectedKey = directory[approval.approverId];
  if (!expectedKey || !safeEqual(expectedKey, approval.publicKey)) return deny("approver_unknown");
  if (approval.permitId !== permit.id || approval.firmId !== permit.firmId || approval.agentId !== permit.agentId) {
    return deny("approval_permit_mismatch");
  }
  if (!safeEqual(approval.actionHash, actionHashValue)) return deny("arguments_changed");
  if (approval.decision !== "approve") return deny("approval_denied");

  const decided = parseTime(approval.decidedAt);
  const approvalExpires = parseTime(approval.expiresAt);
  if (decided === null || approvalExpires === null || approvalExpires <= decided) return deny("approval_window_invalid");
  const windowMs = policy.approvalWindowSeconds * 1000;
  if (approvalExpires - decided > windowMs) return deny("approval_window_invalid");
  if (now < decided) return deny("approval_not_yet_valid");
  if (now >= approvalExpires) return deny("approval_expired");

  return decision("allow", "approved", policy.id, actionHashValue, input.action.tool);
}

function checkRevocations(
  input: EvaluateInput,
  permitKey: string,
  firmId: string,
  permitId: string,
  now: number,
): string | null {
  for (const revocation of input.revocations ?? []) {
    if (!verifyRevocation(revocation)) return "revocation_invalid";
    if (revocation.publicKey !== permitKey || revocation.firmId !== firmId) continue;
    const at = parseTime(revocation.revokedAt);
    if (at === null || at > now) continue;
    if (revocation.targetType === "permit" && revocation.targetId === permitId) return "permit_revoked";
    if (revocation.targetType === "agent" && revocation.targetId === input.action.agentId) return "agent_revoked";
  }
  return null;
}

function identityOk(action: ActionCall): boolean {
  return (
    LOWER_ID.test(action.firmId) &&
    LOWER_ID.test(action.agentId) &&
    ROLE.test(action.agentRole) &&
    VERSION.test(action.agentVersion) &&
    LABEL.test(action.firmLabel) &&
    OPAQUE_OR_LOWER(action.permitId)
  );
}

function OPAQUE_OR_LOWER(value: string): boolean {
  return /^[A-Za-z0-9_-]{4,80}$/.test(value);
}

function safeActionHash(action: ActionCall): string {
  try {
    if (!action || !isPlainObject(action.args)) return "sha256:" + "0".repeat(64);
    return actionHash(action);
  } catch {
    return "sha256:" + "0".repeat(64);
  }
}

function decision(
  outcome: GateDecision["outcome"],
  reason: string,
  policyId: string,
  actionHashValue: string,
  ruleId?: string,
): GateDecision {
  return ruleId
    ? { outcome, reason, policyId, actionHash: actionHashValue, ruleId }
    : { outcome, reason, policyId, actionHash: actionHashValue };
}
