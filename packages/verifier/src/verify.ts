import { isWebAuthnProof, verifyWebAuthnAssertion } from "@gatepass/kit";
import { canonical } from "./canonical.js";
import { demoAuditorPublicKey, digest, safeEqual, verifyText } from "./crypto.js";

const KEYS = [
  "v",
  "kind",
  "id",
  "namespaceId",
  "profileId",
  "playbookId",
  "playbookVersion",
  "policyId",
  "policyVersion",
  "firmId",
  "agentId",
  "permitId",
  "tool",
  "caseRef",
  "argsHash",
  "actionHash",
  "approverId",
  "approverLabel",
  "presence",
  "revokeStatus",
  "result",
  "receiptId",
  "receiptHash",
  "prevHash",
  "at",
  "synthetic",
  "modelVersion",
  "promptHash",
  "outputHash",
  "alg",
  "publicKey",
  "payloadHash",
  "signature",
] as const;

const RESULTS = new Set(["recorded", "would_have_sent", "would_have_closed", "denied", "escalated", "revoked", "executed"]);
const LOWER_ID = /^[a-z0-9_-]{3,64}$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{4,80}$/;
const TOOL_NAME = /^[a-z0-9_]{2,64}$/;
const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const LABEL = /^[A-Za-z0-9 .(),'-]{2,80}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const PUBLIC_KEY = /^[0-9a-f]{64}$/;
const SIGNATURE = /^[0-9a-f]{128}$/;
const MODEL_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export type VerifyStatus = "Valid" | "Tampered" | "Revoked" | "Rejected";

export interface VerifyResult {
  status: VerifyStatus;
  signatureOk: boolean;
  errors: string[];
  id: string | null;
}

export function verifyRecord(value: unknown, options: { args?: Record<string, unknown> } = {}): VerifyResult {
  const parsed = parseDoc(value);
  if (!parsed.record) return { status: "Tampered", signatureOk: false, errors: parsed.errors, id: null };
  const record = parsed.record;
  const errors: string[] = [];
  if (options.args) {
    let action = "";
    try {
      action = digest(canonical({ v: 1, firmId: record.firmId, agentId: record.agentId, permitId: record.permitId, tool: record.tool, args: options.args }));
    } catch {
      action = "";
    }
    if (digest(canonical(options.args)) !== record.argsHash || action !== record.actionHash) errors.push("args_mismatch");
  }
  if (record.approverId !== null && record.approverId === record.agentId) errors.push("same_party");
  const revoked = record.revokeStatus === "revoked" || record.result === "revoked";
  if (errors.includes("same_party")) return { status: "Rejected", signatureOk: true, errors, id: record.id };
  if (errors.includes("args_mismatch")) return { status: "Tampered", signatureOk: true, errors, id: record.id };
  if (revoked) return { status: "Revoked", signatureOk: true, errors, id: record.id };
  return { status: "Valid", signatureOk: true, errors, id: record.id };
}

function parseDoc(value: unknown): { record: RecordDoc | null; errors: string[] } {
  if (!isPlain(value)) return { record: null, errors: ["schema_invalid"] };
  const present = Object.keys(value);
  if (present.length < KEYS.length || present.length > KEYS.length + 2) return { record: null, errors: ["schema_invalid"] };
  for (const key of KEYS) {
    if (!Object.hasOwn(value, key)) return { record: null, errors: ["schema_invalid"] };
  }
  for (const key of present) {
    if (!KEYS.includes(key as (typeof KEYS)[number]) && key !== "signer" && key !== "proof") {
      return { record: null, errors: ["schema_invalid"] };
    }
  }
  if (value.v !== 1 || value.kind !== "gatepass.decision" || value.alg !== "ed25519") return { record: null, errors: ["schema_invalid"] };
  if (!text(value.id, OPAQUE_ID) || !text(value.namespaceId, LOWER_ID) || !text(value.profileId, OPAQUE_ID)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.playbookId, OPAQUE_ID) || !text(value.policyId, LOWER_ID) || !text(value.playbookVersion, DATE) || !text(value.policyVersion, DATE)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.firmId, LOWER_ID) || !text(value.agentId, LOWER_ID) || !text(value.permitId, OPAQUE_ID) || !text(value.tool, TOOL_NAME)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.caseRef, CASE_REF) || !text(value.argsHash, DIGEST) || !text(value.actionHash, DIGEST)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!nullable(value.approverId, LOWER_ID) || !nullable(value.approverLabel, LABEL)) return { record: null, errors: ["schema_invalid"] };
  if (!["software", "passkey_stub", "webauthn_local", "ed25519_local", "unspecified"].includes(String(value.presence))) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!signerShape(value)) return { record: null, errors: ["schema_invalid"] };
  if (value.revokeStatus !== "active" && value.revokeStatus !== "revoked") return { record: null, errors: ["schema_invalid"] };
  if (typeof value.result !== "string" || !RESULTS.has(value.result)) return { record: null, errors: ["schema_invalid"] };
  if (!text(value.receiptId, OPAQUE_ID) || !text(value.receiptHash, DIGEST)) return { record: null, errors: ["schema_invalid"] };
  if (value.prevHash !== null && !text(value.prevHash, DIGEST)) return { record: null, errors: ["schema_invalid"] };
  if (!text(value.at, ISO_UTC) || typeof value.synthetic !== "boolean") return { record: null, errors: ["schema_invalid"] };
  if (!nullable(value.modelVersion, MODEL_REF) || !nullable(value.promptHash, DIGEST) || !nullable(value.outputHash, DIGEST)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.publicKey, PUBLIC_KEY) || !text(value.payloadHash, DIGEST) || !text(value.signature, SIGNATURE)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  const record = value as unknown as RecordDoc;
  const { signature, payloadHash, ...body } = record;
  let payload = "";
  try {
    payload = canonical(body);
  } catch {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!safeEqual(digest(payload), payloadHash)) return { record: null, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, record.publicKey)) return { record: null, errors: ["signature_mismatch"] };
  if (record.publicKey === demoAuditorPublicKey() && record.synthetic !== true) {
    return { record: null, errors: ["demo_key_not_synthetic"] };
  }
  if (value.signer === "webauthn") {
    if (!isWebAuthnProof(value.proof)) return { record: null, errors: ["schema_invalid"] };
    const proof = verifyWebAuthnAssertion(value.proof, record.actionHash);
    if (!proof.ok) return { record: null, errors: ["proof_invalid"] };
  }
  return { record, errors: [] };
}

function signerShape(value: Record<string, unknown>): boolean {
  const hasSigner = Object.hasOwn(value, "signer");
  const hasProof = Object.hasOwn(value, "proof");
  if (!hasSigner && !hasProof) return true;
  if (!hasSigner || !hasProof) return false;
  if (value.signer !== "sample" && value.signer !== "webauthn" && value.signer !== "ed25519") return false;
  if (value.signer === "webauthn") return isWebAuthnProof(value.proof);
  return value.proof === null;
}

interface RecordDoc {
  id: string;
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  argsHash: string;
  actionHash: string;
  approverId: string | null;
  revokeStatus: "active" | "revoked";
  result: string;
  publicKey: string;
  payloadHash: string;
  signature: string;
  synthetic: boolean;
}

function text(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

function nullable(value: unknown, pattern: RegExp): boolean {
  return value === null || text(value, pattern);
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
