import { canonical } from "./canonical.js";
import { publicKeyHex, signText, verifyText } from "./crypto.js";
import { ISO_UTC, LOWER_ID, OPAQUE_ID, PUBLIC_KEY, REASON_CODE, SIGNATURE, isPlainObject } from "./shape.js";
import type { Revocation } from "./types.js";

export interface IssueRevocationInput {
  id: string;
  targetType: "permit" | "agent";
  targetId: string;
  firmId: string;
  reason: string;
  revokedAt: string;
  privateKey: Uint8Array;
}

const REVOCATION_KEYS = [
  "v",
  "id",
  "targetType",
  "targetId",
  "firmId",
  "reason",
  "revokedAt",
  "alg",
  "publicKey",
  "signature",
] as const;

export function issueRevocation(input: IssueRevocationInput): Revocation {
  if (!OPAQUE_ID.test(input.id)) throw new Error("revocation_id");
  if (input.targetType !== "permit" && input.targetType !== "agent") throw new Error("revocation_target");
  if (!OPAQUE_ID.test(input.targetId) && !LOWER_ID.test(input.targetId)) throw new Error("revocation_target");
  if (!LOWER_ID.test(input.firmId)) throw new Error("revocation_firm");
  if (!REASON_CODE.test(input.reason)) throw new Error("revocation_reason");
  if (!ISO_UTC.test(input.revokedAt)) throw new Error("revocation_time");

  const body = {
    v: 1 as const,
    id: input.id,
    targetType: input.targetType,
    targetId: input.targetId,
    firmId: input.firmId,
    reason: input.reason,
    revokedAt: input.revokedAt,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(input.privateKey),
  };
  return { ...body, signature: signText(canonical(body), input.privateKey) };
}

export function verifyRevocation(value: unknown): value is Revocation {
  if (!isPlainObject(value)) return false;
  if (Object.keys(value).length !== REVOCATION_KEYS.length) return false;
  for (const key of REVOCATION_KEYS) {
    if (!Object.hasOwn(value, key)) return false;
  }
  if (value.v !== 1 || value.alg !== "ed25519") return false;
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return false;
  if (value.targetType !== "permit" && value.targetType !== "agent") return false;
  if (typeof value.targetId !== "string" || (!OPAQUE_ID.test(value.targetId) && !LOWER_ID.test(value.targetId))) {
    return false;
  }
  if (typeof value.firmId !== "string" || !LOWER_ID.test(value.firmId)) return false;
  if (typeof value.reason !== "string" || !REASON_CODE.test(value.reason)) return false;
  if (typeof value.revokedAt !== "string" || !ISO_UTC.test(value.revokedAt)) return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  const { signature, ...body } = value;
  return verifyText(canonical(body), signature, value.publicKey);
}
