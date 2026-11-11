import { actionHash } from "./approve.js";
import { canonical } from "./canonical.js";
import { digest, publicKeyHex, safeEqual, signText, verifyText } from "./crypto.js";
import { DEMO_AUDITOR_PUBLIC_KEY } from "./keys.js";
import { verifyPayload } from "./receipt.js";
import { isWebAuthnProof, verifyWebAuthnAssertion, type WebAuthnProof } from "./webauthn.js";
import {
  CASE_REF,
  DIGEST,
  ISO_UTC,
  LABEL,
  LOWER_ID,
  MODEL_REF,
  OPAQUE_ID,
  PUBLIC_KEY,
  SIGNATURE,
  TOOL_NAME,
  isPlainObject,
} from "./shape.js";
import type { Receipt, ReceiptResult } from "./types.js";

const RESULTS = new Set<ReceiptResult>([
  "recorded",
  "would_have_sent",
  "would_have_closed",
  "denied",
  "escalated",
  "revoked",
  "executed",
]);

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

export interface DecisionRecordDoc {
  v: 1;
  kind: "gatepass.decision";
  id: string;
  namespaceId: string;
  profileId: string;
  playbookId: string;
  playbookVersion: string;
  policyId: string;
  policyVersion: string;
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  caseRef: string;
  argsHash: string;
  actionHash: string;
  approverId: string | null;
  approverLabel: string | null;
  presence: "software" | "passkey_stub" | "webauthn_local" | "ed25519_local" | "unspecified";
  revokeStatus: "active" | "revoked";
  result: ReceiptResult;
  receiptId: string;
  receiptHash: string;
  prevHash: string | null;
  at: string;
  synthetic: boolean;
  modelVersion: string | null;
  promptHash: string | null;
  outputHash: string | null;
  signer?: "sample" | "webauthn" | "ed25519";
  proof?: WebAuthnProof | null;
  alg: "ed25519";
  publicKey: string;
  payloadHash: string;
  signature: string;
}

export interface DecisionCheck {
  ok: boolean;
  record: DecisionRecordDoc | null;
  errors: string[];
  callable: boolean;
}

export function issueDecisionRecord(input: {
  id: string;
  receipt: Receipt;
  namespaceId: string;
  profileId: string;
  playbookId: string;
  playbookVersion: string;
  policyId: string;
  policyVersion: string;
  prevHash: string | null;
  revokeStatus?: "active" | "revoked";
  presence?: DecisionRecordDoc["presence"];
  modelVersion?: string | null;
  promptHash?: string | null;
  outputHash?: string | null;
  signer?: "sample" | "webauthn" | "ed25519";
  proof?: WebAuthnProof | null;
  auditorPrivateKey: Uint8Array;
}): DecisionRecordDoc {
  const view = verifyPayload(input.receipt);
  if (view.tone === "rejected") throw new Error("receipt_invalid");
  const revokeStatus = input.revokeStatus ?? (input.receipt.result === "revoked" ? "revoked" : "active");
  return signDoc({
    id: input.id,
    namespaceId: input.namespaceId,
    profileId: input.profileId,
    playbookId: input.playbookId,
    playbookVersion: input.playbookVersion,
    policyId: input.policyId,
    policyVersion: input.policyVersion,
    firmId: input.receipt.firmId,
    agentId: input.receipt.agentId,
    permitId: input.receipt.permitId,
    tool: input.receipt.action,
    caseRef: input.receipt.caseRef,
    argsHash: input.receipt.argsHash,
    actionHash: input.receipt.actionHash,
    approverId: input.receipt.approverRef,
    approverLabel: input.receipt.approverLabel,
    presence: input.presence ?? (input.receipt.approverRef ? "software" : "unspecified"),
    revokeStatus,
    result: input.receipt.result,
    receiptId: input.receipt.id,
    receiptHash: input.receipt.payloadHash,
    prevHash: input.prevHash,
    at: input.receipt.executedAt,
    synthetic: input.receipt.synthetic,
    modelVersion: input.modelVersion ?? null,
    promptHash: input.promptHash ?? null,
    outputHash: input.outputHash ?? null,
    signer: input.signer,
    proof: input.proof,
    privateKey: input.auditorPrivateKey,
  });
}

export function revokeDecisionRecord(input: {
  id: string;
  prior: DecisionRecordDoc;
  at: string;
  auditorPrivateKey: Uint8Array;
}): DecisionRecordDoc {
  const prior = verifyDecisionRecord(input.prior);
  if (!prior.ok || !prior.record) throw new Error("prior_invalid");
  return signDoc({
    id: input.id,
    namespaceId: prior.record.namespaceId,
    profileId: prior.record.profileId,
    playbookId: prior.record.playbookId,
    playbookVersion: prior.record.playbookVersion,
    policyId: prior.record.policyId,
    policyVersion: prior.record.policyVersion,
    firmId: prior.record.firmId,
    agentId: prior.record.agentId,
    permitId: prior.record.permitId,
    tool: prior.record.tool,
    caseRef: prior.record.caseRef,
    argsHash: prior.record.argsHash,
    actionHash: prior.record.actionHash,
    approverId: prior.record.approverId,
    approverLabel: prior.record.approverLabel,
    presence: prior.record.presence,
    revokeStatus: "revoked",
    result: "revoked",
    receiptId: prior.record.receiptId,
    receiptHash: prior.record.receiptHash,
    prevHash: prior.record.payloadHash,
    at: input.at,
    synthetic: prior.record.synthetic,
    modelVersion: prior.record.modelVersion,
    promptHash: prior.record.promptHash,
    outputHash: prior.record.outputHash,
    signer: prior.record.signer,
    proof: prior.record.proof,
    privateKey: input.auditorPrivateKey,
  });
}

export function verifyDecisionRecord(
  value: unknown,
  options: {
    args?: Record<string, unknown>;
    namespaceId?: string;
    requireActive?: boolean;
    now?: string;
    mode?: "sample" | "production";
  } = {},
): DecisionCheck {
  const parsed = parseDoc(value);
  if (!parsed.record) return { ok: false, record: null, errors: parsed.errors, callable: false };
  const record = parsed.record;
  const errors = [...parsed.errors];
  if (options.namespaceId && options.namespaceId !== record.namespaceId) errors.push("namespace_mismatch");
  if (options.args) {
    const argsHash = digest(canonical(options.args));
    let action = "";
    try {
      action = actionHash({
        firmId: record.firmId,
        agentId: record.agentId,
        permitId: record.permitId,
        tool: record.tool === "revoke" ? record.tool : record.tool,
        args: options.args,
      });
    } catch {
      action = "";
    }
    if (!safeEqual(argsHash, record.argsHash) || !safeEqual(action, record.actionHash)) errors.push("args_mismatch");
  }
  if (record.approverId !== null && record.approverId === record.agentId) errors.push("same_party");
  if (options.requireActive && record.revokeStatus !== "active") errors.push("revoked");
  if (options.mode === "production" && record.publicKey === DEMO_AUDITOR_PUBLIC_KEY) errors.push("sample_key");
  if (options.now) {
    const now = Date.parse(options.now);
    const at = Date.parse(record.at);
    if (!Number.isFinite(now) || !Number.isFinite(at) || at > now + 120_000) errors.push("expired");
  }
  const ok = errors.length === 0;
  return { ok, record: ok ? record : record, errors, callable: ok && record.revokeStatus === "active" && record.result !== "revoked" };
}

export function verifyDecisionChain(values: unknown[]): DecisionCheck {
  if (!Array.isArray(values) || values.length === 0) {
    return { ok: false, record: null, errors: ["schema_invalid"], callable: false };
  }
  const checked: DecisionRecordDoc[] = [];
  for (const value of values) {
    const one = verifyDecisionRecord(value);
    if (!one.ok || !one.record) return { ok: false, record: null, errors: one.errors, callable: false };
    checked.push(one.record);
  }
  for (let i = 1; i < checked.length; i += 1) {
    if (checked[i]?.prevHash !== checked[i - 1]?.payloadHash) {
      return { ok: false, record: null, errors: ["chain_broken"], callable: false };
    }
  }
  const head = checked.at(-1) ?? null;
  return {
    ok: true,
    record: head,
    errors: [],
    callable: head !== null && head.revokeStatus === "active" && head.result !== "revoked",
  };
}

export function readApprovalRequest(input: unknown): {
  withHuman: true;
  tool: string;
  args: Record<string, unknown>;
  agentId: string;
  caseRef: string;
} {
  if (!isPlainObject(input) || input.withHuman !== true) throw new Error("approval_request_invalid");
  if (typeof input.tool !== "string" || !TOOL_NAME.test(input.tool)) throw new Error("approval_request_invalid");
  if (!isPlainObject(input.args)) throw new Error("approval_request_invalid");
  if (typeof input.agentId !== "string" || !LOWER_ID.test(input.agentId)) throw new Error("approval_request_invalid");
  const caseRef = input.args.caseRef;
  if (typeof caseRef !== "string" || !CASE_REF.test(caseRef)) throw new Error("approval_request_invalid");
  return { withHuman: true, tool: input.tool, args: input.args, agentId: input.agentId, caseRef };
}

function signDoc(input: {
  id: string;
  namespaceId: string;
  profileId: string;
  playbookId: string;
  playbookVersion: string;
  policyId: string;
  policyVersion: string;
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  caseRef: string;
  argsHash: string;
  actionHash: string;
  approverId: string | null;
  approverLabel: string | null;
  presence: "software" | "passkey_stub" | "webauthn_local" | "ed25519_local" | "unspecified";
  revokeStatus: "active" | "revoked";
  result: ReceiptResult;
  receiptId: string;
  receiptHash: string;
  prevHash: string | null;
  at: string;
  synthetic: boolean;
  modelVersion: string | null;
  promptHash: string | null;
  outputHash: string | null;
  signer?: "sample" | "webauthn" | "ed25519";
  proof?: WebAuthnProof | null;
  privateKey: Uint8Array;
}): DecisionRecordDoc {
  const publicKey = publicKeyHex(input.privateKey);
  if (publicKey === DEMO_AUDITOR_PUBLIC_KEY && input.synthetic !== true) throw new Error("demo_key_requires_synthetic_flag");
  const body = {
    v: 1 as const,
    kind: "gatepass.decision" as const,
    id: input.id,
    namespaceId: input.namespaceId,
    profileId: input.profileId,
    playbookId: input.playbookId,
    playbookVersion: input.playbookVersion,
    policyId: input.policyId,
    policyVersion: input.policyVersion,
    firmId: input.firmId,
    agentId: input.agentId,
    permitId: input.permitId,
    tool: input.tool,
    caseRef: input.caseRef,
    argsHash: input.argsHash,
    actionHash: input.actionHash,
    approverId: input.approverId,
    approverLabel: input.approverLabel,
    presence: input.presence,
    revokeStatus: input.revokeStatus,
    result: input.result,
    receiptId: input.receiptId,
    receiptHash: input.receiptHash,
    prevHash: input.prevHash,
    at: input.at,
    synthetic: input.synthetic,
    modelVersion: input.modelVersion,
    promptHash: input.promptHash,
    outputHash: input.outputHash,
    alg: "ed25519" as const,
    publicKey,
    ...(input.signer ? { signer: input.signer, proof: input.proof ?? null } : {}),
  };
  const payload = canonical(body);
  const doc: DecisionRecordDoc = { ...body, payloadHash: digest(payload), signature: signText(payload, input.privateKey) };
  const check = parseDoc(doc);
  if (!check.record) throw new Error(check.errors.join(",") || "schema_invalid");
  return doc;
}

const OPTIONAL_KEYS = new Set(["signer", "proof"]);

function parseDoc(value: unknown): { record: DecisionRecordDoc | null; errors: string[] } {
  if (!isPlainObject(value)) return { record: null, errors: ["schema_invalid"] };
  const present = Object.keys(value);
  if (present.length < KEYS.length || present.length > KEYS.length + OPTIONAL_KEYS.size) {
    return { record: null, errors: ["schema_invalid"] };
  }
  for (const key of KEYS) {
    if (!Object.hasOwn(value, key)) return { record: null, errors: ["schema_invalid"] };
  }
  for (const key of present) {
    if (!KEYS.includes(key as (typeof KEYS)[number]) && !OPTIONAL_KEYS.has(key)) {
      return { record: null, errors: ["schema_invalid"] };
    }
  }
  if (value.v !== 1 || value.kind !== "gatepass.decision" || value.alg !== "ed25519") {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.namespaceId !== "string" || !LOWER_ID.test(value.namespaceId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.profileId !== "string" || !OPAQUE_ID.test(value.profileId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.playbookId !== "string" || !OPAQUE_ID.test(value.playbookId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.policyId !== "string" || !LOWER_ID.test(value.policyId)) return { record: null, errors: ["schema_invalid"] };
  if (!dateOk(value.playbookVersion) || !dateOk(value.policyVersion)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.firmId !== "string" || !LOWER_ID.test(value.firmId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.agentId !== "string" || !LOWER_ID.test(value.agentId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.permitId !== "string" || !OPAQUE_ID.test(value.permitId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.tool !== "string" || !TOOL_NAME.test(value.tool)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.caseRef !== "string" || !CASE_REF.test(value.caseRef)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.argsHash !== "string" || !DIGEST.test(value.argsHash)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.actionHash !== "string" || !DIGEST.test(value.actionHash)) return { record: null, errors: ["schema_invalid"] };
  if (!nullableId(value.approverId) || !nullableLabel(value.approverLabel)) return { record: null, errors: ["schema_invalid"] };
  if (
    value.presence !== "software" &&
    value.presence !== "passkey_stub" &&
    value.presence !== "webauthn_local" &&
    value.presence !== "ed25519_local" &&
    value.presence !== "unspecified"
  ) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!signerOk(value)) return { record: null, errors: ["schema_invalid"] };
  if (value.revokeStatus !== "active" && value.revokeStatus !== "revoked") return { record: null, errors: ["schema_invalid"] };
  if (typeof value.result !== "string" || !RESULTS.has(value.result as ReceiptResult)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.receiptId !== "string" || !OPAQUE_ID.test(value.receiptId)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.receiptHash !== "string" || !DIGEST.test(value.receiptHash)) return { record: null, errors: ["schema_invalid"] };
  if (value.prevHash !== null && (typeof value.prevHash !== "string" || !DIGEST.test(value.prevHash))) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (typeof value.at !== "string" || !ISO_UTC.test(value.at)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.synthetic !== "boolean") return { record: null, errors: ["schema_invalid"] };
  if (!nullableModel(value.modelVersion)) return { record: null, errors: ["schema_invalid"] };
  if (!nullableDigest(value.promptHash) || !nullableDigest(value.outputHash)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.payloadHash !== "string" || !DIGEST.test(value.payloadHash)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return { record: null, errors: ["schema_invalid"] };
  const record = value as unknown as DecisionRecordDoc;
  const { signature, payloadHash, ...body } = record;
  let payload = "";
  try {
    payload = canonical(body);
  } catch {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!safeEqual(digest(payload), payloadHash)) return { record: null, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, record.publicKey)) return { record: null, errors: ["signature_mismatch"] };
  if (record.publicKey === DEMO_AUDITOR_PUBLIC_KEY && record.synthetic !== true) {
    return { record: null, errors: ["demo_key_not_synthetic"] };
  }
  if (record.signer === "sample" && (record.synthetic !== true || record.publicKey !== DEMO_AUDITOR_PUBLIC_KEY)) {
    return { record: null, errors: ["sample_signer"] };
  }
  if ((record.signer === "webauthn" || record.signer === "ed25519") && (record.synthetic === true || record.publicKey === DEMO_AUDITOR_PUBLIC_KEY)) {
    return { record: null, errors: ["sample_key"] };
  }
  if (record.signer === "webauthn") {
    if (!record.proof || !isWebAuthnProof(record.proof)) return { record: null, errors: ["schema_invalid"] };
    const proof = verifyWebAuthnAssertion(record.proof, record.actionHash);
    if (!proof.ok) return { record: null, errors: ["proof_invalid"] };
  } else if (record.proof != null) {
    return { record: null, errors: ["schema_invalid"] };
  }
  return { record, errors: [] };
}

function signerOk(value: Record<string, unknown>): boolean {
  const hasSigner = Object.hasOwn(value, "signer");
  const hasProof = Object.hasOwn(value, "proof");
  if (!hasSigner && !hasProof) return true;
  if (!hasSigner || !hasProof) return false;
  if (value.signer !== "sample" && value.signer !== "webauthn" && value.signer !== "ed25519") return false;
  if (value.signer === "webauthn") return isWebAuthnProof(value.proof);
  return value.proof === null;
}

function dateOk(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function nullableId(value: unknown): boolean {
  return value === null || (typeof value === "string" && LOWER_ID.test(value));
}

function nullableLabel(value: unknown): boolean {
  return value === null || (typeof value === "string" && LABEL.test(value));
}

function nullableModel(value: unknown): boolean {
  return value === null || (typeof value === "string" && MODEL_REF.test(value));
}

function nullableDigest(value: unknown): boolean {
  return value === null || (typeof value === "string" && DIGEST.test(value));
}
