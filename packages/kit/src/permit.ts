import { canonical } from "./canonical.js";
import { digest, publicKeyHex, signText, verifyText } from "./crypto.js";
import { ISO_UTC, LOWER_ID, OPAQUE_ID, PUBLIC_KEY, SIGNATURE, TOOL_NAME, isPlainObject, parseTime } from "./shape.js";
import type { Permit, Policy } from "./types.js";

export interface IssuePermitInput {
  id: string;
  firmId: string;
  agentId: string;
  taskClass: string;
  tools: string[];
  issuedAt: string;
  expiresAt: string;
  privateKey: Uint8Array;
}

const PERMIT_KEYS = [
  "v",
  "id",
  "firmId",
  "agentId",
  "taskClass",
  "tools",
  "issuedAt",
  "expiresAt",
  "alg",
  "publicKey",
  "signature",
] as const;

export function issuePermit(input: IssuePermitInput, policy: Policy): Permit {
  if (!OPAQUE_ID.test(input.id)) throw new Error("permit_id");
  if (!LOWER_ID.test(input.firmId) || !LOWER_ID.test(input.agentId)) throw new Error("permit_identity");
  if (!/^[a-z0-9_-]{2,64}$/.test(input.taskClass) || input.taskClass === "*") throw new Error("ambiguous_scope");
  if (!Array.isArray(input.tools) || input.tools.length === 0 || input.tools.length > 32) {
    throw new Error("ambiguous_scope");
  }
  const seen = new Set<string>();
  for (const tool of input.tools) {
    if (tool === "*" || !TOOL_NAME.test(tool) || !policy.tools[tool] || seen.has(tool)) {
      throw new Error("ambiguous_scope");
    }
    seen.add(tool);
  }
  const issued = parseTime(input.issuedAt);
  const expires = parseTime(input.expiresAt);
  if (issued === null || expires === null || expires <= issued) throw new Error("permit_time");

  const body = {
    v: 1 as const,
    id: input.id,
    firmId: input.firmId,
    agentId: input.agentId,
    taskClass: input.taskClass,
    tools: input.tools,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(input.privateKey),
  };
  return { ...body, signature: signText(canonical(body), input.privateKey) };
}

export function verifyPermit(value: unknown): value is Permit {
  if (!isPermitShape(value)) return false;
  const { signature, ...body } = value;
  return verifyText(canonical(body), signature, value.publicKey);
}

export function permitDigest(permit: Permit): string {
  return digest(canonical(permit));
}

function isPermitShape(value: unknown): value is Permit {
  if (!isPlainObject(value)) return false;
  if (Object.keys(value).length !== PERMIT_KEYS.length) return false;
  for (const key of PERMIT_KEYS) {
    if (!Object.hasOwn(value, key)) return false;
  }
  if (value.v !== 1 || value.alg !== "ed25519") return false;
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return false;
  if (typeof value.firmId !== "string" || !LOWER_ID.test(value.firmId)) return false;
  if (typeof value.agentId !== "string" || !LOWER_ID.test(value.agentId)) return false;
  if (typeof value.taskClass !== "string" || !/^[a-z0-9_-]{2,64}$/.test(value.taskClass)) return false;
  if (!Array.isArray(value.tools) || value.tools.length === 0 || value.tools.length > 32) return false;
  for (const tool of value.tools) {
    if (typeof tool !== "string" || !TOOL_NAME.test(tool)) return false;
  }
  if (typeof value.issuedAt !== "string" || !ISO_UTC.test(value.issuedAt)) return false;
  if (typeof value.expiresAt !== "string" || !ISO_UTC.test(value.expiresAt)) return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  return true;
}
