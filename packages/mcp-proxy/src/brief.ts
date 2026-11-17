import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";

export interface RoleBrief {
  ops: string;
  engineer: string;
  approver: string;
}

export type RecordVerdict = "Valid" | "Tampered" | "Revoked" | "Rejected";

/**
 * Same words as `verdictWord` in apps/verify/src/main.ts.
 * Valid means the signature checks and the record is not revoked.
 * It does not mean a bank moved money.
 */
export function recordVerdict(value: unknown): RecordVerdict {
  const check = verifyDecisionRecord(value);
  if (check.errors.includes("same_party")) return "Rejected";
  if (check.ok && check.record && (check.record.revokeStatus === "revoked" || check.record.result === "revoked")) {
    return "Revoked";
  }
  if (!check.ok || !check.record) return "Tampered";
  return "Valid";
}

export function briefFor(record: DecisionRecordDoc): RoleBrief {
  const verdict = recordVerdict(record);
  const approver = record.approverLabel ?? "standing policy";
  return {
    ops: `Ops: ${record.tool} on ${record.caseRef} checks as ${verdict}. Result ${record.result}. Only the signed arguments are covered.`,
    engineer: `Engineer: action hash ${record.actionHash}. A changed argument does not match this record.`,
    approver: `Approver: ${approver}. Hold runs only while the check says Valid.`,
  };
}
