import { issueApproval } from "./approve.js";
import { issuePermit } from "./permit.js";
import { issueReceipt } from "./receipt.js";
import { parsePolicy } from "./policy.js";
import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoApproverKeys,
  demoPrivateKey,
} from "./keys.js";
import type { ActionCall, Permit, Policy, Receipt } from "./types.js";

export const SAMPLE_NOW = "2026-10-28T18:02:14.000Z";
export const SAMPLE_FIRM_ID = "firm_demo_bd";
export const SAMPLE_FIRM_LABEL = "Demo BD (synthetic)";
export const SAMPLE_CASE = "ACAT-1182";
export const SAMPLE_FOCUS_ID = "gp_rc_7Q2X";

const ISSUED_AT = "2026-10-28T14:00:00.000Z";
const EXPIRES_AT = "2026-11-03T22:00:00.000Z";
const READ_AT = "2026-10-28T18:01:40.000Z";
const DECIDED_AT = "2026-10-28T18:02:11.000Z";

export interface SampleChain {
  label: "synthetic";
  focusId: string;
  chain: Receipt[];
}

export function buildSampleChain(policyInput: unknown): SampleChain {
  const policy = parsePolicy(policyInput);
  const scout = openPermit(policy, {
    id: "pm_scout_read",
    agentId: "scout-01",
    taskClass: "read",
    tools: ["read_case"],
  });
  const drafter = openPermit(policy, {
    id: "pm_acat_status",
    agentId: "drafter-02",
    taskClass: "acat_status",
    tools: ["read_case", "draft_status", "send_status", "send_client_message", "close_transfer"],
  });

  const readAction = action({
    agentId: "scout-01",
    agentRole: "scout",
    permitId: scout.id,
    tool: "read_case",
    args: { caseRef: SAMPLE_CASE },
  });
  const readReceipt = issueReceipt({
    id: "gp_rc_READ1182",
    policy,
    action: readAction,
    permit: scout,
    now: READ_AT,
    result: "recorded",
    prevHash: null,
    synthetic: true,
    caseRef: SAMPLE_CASE,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });

  const sendAction = action({
    agentId: "drafter-02",
    agentRole: "drafter",
    permitId: drafter.id,
    tool: "send_status",
    args: { caseRef: SAMPLE_CASE, template: "pending_at_clearing" },
  });
  const approval = issueApproval({
    id: "ap_acat_1182",
    action: sendAction,
    permit: drafter,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: DECIDED_AT,
    approvalWindowSeconds: policy.approvalWindowSeconds,
    privateKey: demoPrivateKey("approver"),
  });
  const sendReceipt = issueReceipt({
    id: SAMPLE_FOCUS_ID,
    policy,
    action: sendAction,
    permit: drafter,
    approval,
    approverKeys: demoApproverKeys(),
    now: SAMPLE_NOW,
    result: "would_have_sent",
    prevHash: readReceipt.payloadHash,
    synthetic: true,
    caseRef: SAMPLE_CASE,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });

  return { label: "synthetic", focusId: SAMPLE_FOCUS_ID, chain: [readReceipt, sendReceipt] };
}

function openPermit(
  policy: Policy,
  input: { id: string; agentId: string; taskClass: string; tools: string[] },
): Permit {
  return issuePermit(
    {
      ...input,
      firmId: SAMPLE_FIRM_ID,
      issuedAt: ISSUED_AT,
      expiresAt: EXPIRES_AT,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
}

function action(input: {
  agentId: string;
  agentRole: ActionCall["agentRole"];
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}): ActionCall {
  return {
    firmId: SAMPLE_FIRM_ID,
    firmLabel: SAMPLE_FIRM_LABEL,
    agentVersion: "v1.4",
    ...input,
  };
}
