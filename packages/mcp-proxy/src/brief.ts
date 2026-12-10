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
  const approver = record.approverLabel ?? (record.result === "recorded" ? "standing policy" : "none on this record");
  const method = record.signer === "webauthn"
    ? "Signed with a passkey."
    : record.signer === "ed25519"
      ? "Signed with the key on this computer."
      : record.signer === "sample" || record.synthetic
        ? "Signed with the public sample key."
        : "Signed with the key on this record.";
  const ops = record.result === "denied" && verdict === "Valid"
    ? `Ops: ${record.tool} on ${record.caseRef} was denied. The file still checks as Valid, which means the signature holds. The tool did not run.`
    : `Ops: ${record.tool} on ${record.caseRef} checks as ${verdict}. Result ${record.result}. Only the signed arguments are covered.`;
  return {
    ops,
    engineer: `Engineer: action hash ${record.actionHash}. A changed argument does not match this record.`,
    approver: `Approver: ${approver}. ${method} Hold runs only while the check says Valid.`,
  };
}
