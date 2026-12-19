import { actionDigestInput, canonical } from "./canonical.js";
import { canonicalBytes, type CanonId } from "@gatepass/receipt";
import { digest, publicKeyHex, signText, verifyText } from "./crypto.js";
import { DIGEST, ISO_UTC, LABEL, LOWER_ID, OPAQUE_ID, PUBLIC_KEY, SIGNATURE, isPlainObject, parseTime } from "./shape.js";
import type { ActionCall, Approval, Permit } from "./types.js";

export interface IssueApprovalInput {
  id: string;
  action: ActionCall;
  permit: Permit;
  approverId: string;
  approverLabel: string;
  decision: "approve" | "deny";
  decidedAt: string;
  approvalWindowSeconds: number;
  privateKey: Uint8Array;
}

const APPROVAL_KEYS = [
  "v",
  "id",
  "permitId",
  "firmId",
  "agentId",
  "approverId",
  "approverLabel",
  "actionHash",
  "decision",
  "decidedAt",
  "expiresAt",
  "alg",
  "publicKey",
  "signature",
] as const;

export function actionHash(action: Pick<ActionCall, "firmId" | "agentId" | "permitId" | "tool" | "args">, canon: CanonId = "jcs"): string {
  return digest(canonicalBytes(actionDigestInput(action), canon));
}

export function issueApproval(input: IssueApprovalInput): Approval {
  if (!OPAQUE_ID.test(input.id)) throw new Error("approval_id");
  if (!LOWER_ID.test(input.approverId)) throw new Error("approver_missing");
  if (!LABEL.test(input.approverLabel)) throw new Error("approver_missing");
  if (input.decision !== "approve" && input.decision !== "deny") throw new Error("approval_decision");
  if (!Number.isInteger(input.approvalWindowSeconds) || input.approvalWindowSeconds < 30) {
    throw new Error("approval_window");
  }
  const decided = parseTime(input.decidedAt);
  if (decided === null) throw new Error("approval_time");
  const expiresAt = new Date(decided + input.approvalWindowSeconds * 1000).toISOString();
  if (input.action.permitId !== input.permit.id) throw new Error("approval_permit");
  if (input.action.firmId !== input.permit.firmId || input.action.agentId !== input.permit.agentId) {
    throw new Error("approval_permit");
  }

  const body = {
    v: 1 as const,
    id: input.id,
    permitId: input.permit.id,
    firmId: input.permit.firmId,
    agentId: input.permit.agentId,
    approverId: input.approverId,
    approverLabel: input.approverLabel,
    actionHash: actionHash(input.action),
    decision: input.decision,
    decidedAt: input.decidedAt,
    expiresAt,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(input.privateKey),
  };
  return { ...body, signature: signText(canonical(body), input.privateKey) };
}

export function verifyApproval(value: unknown): value is Approval {
  if (!isPlainObject(value)) return false;
  if (Object.keys(value).length !== APPROVAL_KEYS.length) return false;
  for (const key of APPROVAL_KEYS) {
    if (!Object.hasOwn(value, key)) return false;
  }
  if (value.v !== 1 || value.alg !== "ed25519") return false;
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return false;
  if (typeof value.permitId !== "string" || !OPAQUE_ID.test(value.permitId)) return false;
  if (typeof value.firmId !== "string" || !LOWER_ID.test(value.firmId)) return false;
  if (typeof value.agentId !== "string" || !LOWER_ID.test(value.agentId)) return false;
  if (typeof value.approverId !== "string" || !LOWER_ID.test(value.approverId)) return false;
  if (typeof value.approverLabel !== "string" || !LABEL.test(value.approverLabel)) return false;
  if (typeof value.actionHash !== "string" || !DIGEST.test(value.actionHash)) return false;
  if (value.decision !== "approve" && value.decision !== "deny") return false;
  if (typeof value.decidedAt !== "string" || !ISO_UTC.test(value.decidedAt)) return false;
  if (typeof value.expiresAt !== "string" || !ISO_UTC.test(value.expiresAt)) return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  const { signature, ...body } = value;
  return verifyText(canonical(body), signature, value.publicKey);
}
