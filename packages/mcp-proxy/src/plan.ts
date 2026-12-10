import { budgetFor, multiFor, thresholdMinor, type BudgetRule, type CallPolicy } from "./call-policy.js";
import type { CallKind } from "./classify.js";
import type { ParsedAmount } from "./amount.js";

const FAIL_CLOSED_MINOR = 1_000_000n;

export interface LiveGrant {
  payloadHash: string;
  recordId: string;
  policyDigest: string;
  currency: string;
  tools: string[];
  windowStart: string;
  windowEnd: string;
  maxCount: number;
  maxSum: string;
  maxMinor: bigint;
  spentCount: number;
  spentMinor: bigint;
  revoked: boolean;
}

export interface CallPlan {
  hold: boolean;
  required: number;
  budgetRule: BudgetRule | null;
  grant: LiveGrant | null;
  reason: "standing" | "budget" | "approval" | "unclassified" | "destructive" | "amount_unreadable" | "policy_rejected";
}

export function planCall(input: {
  tool: string;
  kind: CallKind;
  quiet: boolean;
  defaultDeny: boolean;
  destructiveHold: boolean;
  policy: CallPolicy | null;
  amount: ParsedAmount | null;
  amountOk: boolean;
  nowMs: number;
  grants: readonly LiveGrant[];
}): CallPlan {
  if (input.quiet || input.kind === "read") {
    return { hold: false, required: 0, budgetRule: null, grant: null, reason: "standing" };
  }
  if (input.kind === "standing") {
    return {
      hold: input.defaultDeny,
      required: input.defaultDeny ? 1 : 0,
      budgetRule: null,
      grant: null,
      reason: "standing",
    };
  }
  if (input.kind === "unclassified") {
    return { hold: true, required: 1, budgetRule: null, grant: null, reason: input.policy ? "unclassified" : "policy_rejected" };
  }
  if (input.kind === "destructive") {
    if (!input.destructiveHold) return { hold: false, required: 0, budgetRule: null, grant: null, reason: "standing" };
    return { hold: true, required: 1, budgetRule: null, grant: null, reason: "destructive" };
  }
  if (!input.amountOk || !input.amount) {
    return { hold: true, required: 1, budgetRule: null, grant: null, reason: "amount_unreadable" };
  }
  const amount = input.amount;
  if (!input.policy) {
    const required = amount.minor >= FAIL_CLOSED_MINOR ? 2 : 1;
    return { hold: true, required, budgetRule: null, grant: null, reason: "policy_rejected" };
  }
  const threshold = thresholdMinor(input.policy, input.tool, amount.currency);
  if (threshold !== null && amount.minor <= threshold) {
    return { hold: false, required: 0, budgetRule: null, grant: null, reason: "standing" };
  }
  const multi = multiFor(input.policy, amount.currency, amount.minor);
  const required = multi?.required ?? 1;
  if (required > 1) {
    return { hold: true, required, budgetRule: null, grant: null, reason: "approval" };
  }
  const grant = matchingGrant(input.grants, input.policy, input.tool, amount, input.nowMs);
  if (grant) return { hold: false, required: 0, budgetRule: null, grant, reason: "budget" };
  const rule = budgetFor(input.policy, input.tool, amount.currency, amount.minor);
  return { hold: true, required: 1, budgetRule: rule, grant: null, reason: "approval" };
}

function matchingGrant(grants: readonly LiveGrant[], policy: CallPolicy, tool: string, amount: ParsedAmount, nowMs: number): LiveGrant | null {
  for (const grant of grants) {
    if (grant.revoked || grant.policyDigest !== policy.digest) continue;
    if (grant.currency !== amount.currency || !grant.tools.includes(tool)) continue;
    const start = Date.parse(grant.windowStart);
    const end = Date.parse(grant.windowEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end) || nowMs < start || nowMs >= end) continue;
    if (grant.spentCount >= grant.maxCount) continue;
    if (grant.spentMinor + amount.minor > grant.maxMinor) continue;
    return grant;
  }
  return null;
}

export function challengeText(tool: string, plan: CallPlan, signed: number): string {
  const again = "Approve on this computer, then call again with the same arguments.";
  if (signed > 0 && plan.required > signed) {
    return `${signed} of ${plan.required} approvals are recorded. A different key must approve. ${tool} was not run. ${again}`;
  }
  if (plan.reason === "unclassified" || plan.reason === "policy_rejected") {
    return `This write could not be classified. ${tool} was not run. ${again}`;
  }
  if (plan.reason === "destructive") {
    return `This can destroy data or access. ${tool} was not run. ${again}`;
  }
  if (plan.reason === "amount_unreadable") {
    return `The amount could not be read. ${tool} was not run. ${again}`;
  }
  if (plan.required > 1) {
    return `This amount needs ${plan.required} different keys. ${tool} was not run. ${again}`;
  }
  return `Needs a person. ${tool} was not run. ${again}`;
}
