import { integrityShape, isWebAuthnProof, toolDefinitionHash, verifyMandate, verifyWebAuthnAssertion, type ResolvedTarget, type ToolDefinitionInput } from "@gatepass/kit";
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

export function verifyRecord(value: unknown, options: {
  args?: Record<string, unknown>;
  resolvedTargets?: readonly ResolvedTarget[];
  tool?: ToolDefinitionInput;
  mandate?: unknown;
} = {}): VerifyResult {
  const parsed = parseDoc(value);
  if (!parsed.record) return { status: "Tampered", signatureOk: false, errors: parsed.errors, id: null };
  const record = parsed.record;
  const errors: string[] = [];
  if (options.args && !argsBound(record, options.args)) errors.push("args_mismatch");
  if (options.resolvedTargets && record.targetHash && digest(canonical(options.resolvedTargets)) !== record.targetHash) errors.push("target_mismatch");
  if (options.tool && record.toolDefinitionHash && toolDefinitionHash(options.tool) !== record.toolDefinitionHash) errors.push("tool_definition");
  if (options.mandate && record.mandateRef) {
    const mandate = verifyMandate(options.mandate);
    if (!mandate.ok || mandate.mandate.payloadHash !== record.mandateRef) errors.push("mandate_mismatch");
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
  const v2 = value.v === 2 || value.v === 3;
  const extra = ["rawArgsHash", "budgetRef", "amount", "currency", "approvalsRequired", "signatures", "budgetGrant"];
  if (value.v === 3) extra.push("toolDefinitionHash", "resolvedTargets", "targetHash", "mandateRef", "seq", "logId");
  const present = Object.keys(value);
  const min = KEYS.length + (v2 ? extra.length : 0);
  const max = min + 2;
  if (present.length < min || present.length > max) return { record: null, errors: ["schema_invalid"] };
  for (const key of KEYS) {
    if (!Object.hasOwn(value, key)) return { record: null, errors: ["schema_invalid"] };
  }
  if (v2) {
    for (const key of extra) if (!Object.hasOwn(value, key)) return { record: null, errors: ["schema_invalid"] };
  }
  for (const key of present) {
    const known = KEYS.includes(key as (typeof KEYS)[number]) || key === "signer" || key === "proof" || (v2 && extra.includes(key));
    if (!known) return { record: null, errors: ["schema_invalid"] };
  }
  if ((value.v !== 1 && value.v !== 2 && value.v !== 3) || value.kind !== "gatepass.decision" || value.alg !== "ed25519") {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (v2 && !v2Shape(value)) return { record: null, errors: ["schema_invalid"] };
  if (value.v === 3 && !integrityShape(value)) return { record: null, errors: ["schema_invalid"] };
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
  if ((value.v === 2 || value.v === 3) && !approvalsOk(value, record.actionHash)) return { record: null, errors: ["signature_mismatch"] };
  return { record, errors: [] };
}

function argsBound(record: RecordDoc, args: Record<string, unknown>): boolean {
  if (pairMatches(record, args)) return true;
  if (record.v === 2 || record.v === 3) {
    if (args.caseRef !== record.caseRef) return false;
    const rest = { ...args };
    delete rest.caseRef;
    return pairMatches(record, rest);
  }
  if (typeof args.caseRef === "string") return false;
  if (typeof record.caseRef !== "string") return false;
  return pairMatches(record, { ...args, caseRef: record.caseRef });
}

function pairMatches(record: RecordDoc, args: Record<string, unknown>): boolean {
  try {
    const action = digest(canonical({ v: 1, firmId: record.firmId, agentId: record.agentId, permitId: record.permitId, tool: record.tool, args }));
    const expected = (record.v === 2 || record.v === 3) && record.rawArgsHash ? record.rawArgsHash : record.argsHash;
    return digest(canonical(args)) === expected && action === record.actionHash;
  } catch {
    return false;
  }
}

function v2Shape(value: Record<string, unknown>): boolean {
  if (typeof value.rawArgsHash !== "string" || value.rawArgsHash !== value.argsHash) return false;
  if (typeof value.approvalsRequired !== "number" || !Number.isInteger(value.approvalsRequired)) return false;
  if (!Array.isArray(value.signatures)) return false;
  if (value.approvalsRequired === 0) return value.signatures.length === 0;
  return value.signatures.length >= value.approvalsRequired;
}

function approvalsOk(value: Record<string, unknown>, actionHash: string): boolean {
  if (!Array.isArray(value.signatures)) return false;
  const seen = new Set<string>();
  for (const item of value.signatures) {
    if (!item || typeof item !== "object") return false;
    const signature = item as Record<string, unknown>;
    if (typeof signature.publicKey !== "string" || typeof signature.signature !== "string" || typeof signature.approverId !== "string") return false;
    if (signature.decision !== "approve" && signature.decision !== "deny") return false;
    if (typeof signature.decidedAt !== "string") return false;
    const proofKey = signature.proof && typeof signature.proof === "object" ? (signature.proof as { publicKey?: unknown }).publicKey : null;
    const identity = signature.signer === "webauthn" && typeof proofKey === "string" ? proofKey : signature.publicKey;
    if (seen.has(identity)) return false;
    seen.add(identity);
    const statement = canonical({
      v: 1,
      actionHash,
      approverId: signature.approverId,
      decision: signature.decision,
      decidedAt: signature.decidedAt,
    });
    if (!verifyText(statement, signature.signature, signature.publicKey)) return false;
  }
  return true;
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
  v?: number;
  targetHash?: string;
  toolDefinitionHash?: string | null;
  mandateRef?: string | null;
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  caseRef?: string;
  argsHash: string;
  rawArgsHash?: string;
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
