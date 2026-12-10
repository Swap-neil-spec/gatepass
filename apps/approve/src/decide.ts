import {
  buildSamePartyDecision,
  demoApproverKeys,
  demoPrivateKey,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  parsePolicy,
  revokeDecisionRecord,
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { verifyRecord, type VerifyResult, type VerifyStatus } from "@gatepass/verifier";
import playbookJson from "../../../packages/kit/policy/playbook-restricted.json";
import policyJson from "../../../packages/kit/policy/restricted.json";
import tierJson from "../../../packages/kit/policy/tier.json";
import { FIRM_ID, FIRM_LABEL, PERMIT_EXPIRES, PERMIT_ISSUED, exactAction, type PendingApproval } from "./queue.js";

const policy = parsePolicy(policyJson);
const playbook = playbookJson as { id: string; version: string };

export function issueDeskRecord(item: PendingApproval, decision: "approve" | "deny", now: string): DecisionRecordDoc {
  const slug = item.id.replace(/-/g, "_");
  const action = {
    firmId: FIRM_ID,
    firmLabel: FIRM_LABEL,
    agentId: item.agentId,
    agentRole: item.agentRole,
    agentVersion: "v1.4",
    permitId: exactAction(item).permitId,
    tool: item.tool,
    args: item.args,
  };
  const permit = issuePermit(
    {
      id: action.permitId,
      firmId: FIRM_ID,
      agentId: item.agentId,
      taskClass: "restricted_ops",
      tools: ["submit_vendor_payment", "update_account_instruction", "enter_order"],
      issuedAt: PERMIT_ISSUED,
      expiresAt: PERMIT_EXPIRES,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
  const approval = issueApproval({
    id: `ap_${slug}`,
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision,
    decidedAt: now,
    approvalWindowSeconds: policy.approvalWindowSeconds,
    privateKey: demoPrivateKey("approver"),
  });
  const receipt = issueReceipt({
    id: `gp_rc_${slug}`,
    policy,
    action,
    permit,
    approval,
    approverKeys: demoApproverKeys(),
    now,
    result: decision === "approve" ? "would_have_sent" : "denied",
    prevHash: null,
    synthetic: true,
    caseRef: item.caseRef,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return issueDecisionRecord({
    id: `dr_${slug}`,
    receipt,
    namespaceId: "ns_synthetic_bd",
    profileId: "gp_ns_synthetic_bd",
    playbookId: playbook.id,
    playbookVersion: playbook.version,
    policyId: policy.id,
    policyVersion: policy.version,
    prevHash: null,
    presence: "webauthn_local",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
}

export function checkRecord(record: DecisionRecordDoc, args: Record<string, unknown>): VerifyResult {
  return verifyRecord(record, { args });
}

export interface VerdictSample {
  label: string;
  detail: string;
  status: VerifyStatus;
}

export function verdictSamples(record: DecisionRecordDoc, args: Record<string, unknown>): VerdictSample[] {
  const live = checkRecord(record, args);
  const tampered = verifyRecord({ ...record, result: "executed" }, { args });
  const revoked = verifyRecord(
    revokeDecisionRecord({
      id: `${record.id}_revoke`,
      prior: record,
      at: record.at,
      auditorPrivateKey: demoPrivateKey("auditor"),
    }),
  );
  const rejected = verifyRecord(buildSamePartyDecision(tierJson));
  return [
    { label: "This decision", detail: "The record you just signed.", status: live.status },
    { label: "Changed byte", detail: "One field in the record was edited.", status: tampered.status },
    { label: "Later revoke", detail: "A revoke link follows this record.", status: revoked.status },
    { label: "Same party", detail: "The requester and the approver are the same person.", status: rejected.status },
  ];
}
