import { actionHash } from "./approve.js";
import { canonical } from "./canonical.js";
import { canonicalBytes, parseCanon, type CanonId } from "@gatepass/receipt";
import { digest, publicKeyHex, safeEqual, signText, verifyText } from "./crypto.js";
import { integrityShape, toolDefinitionHash, verifyMandate, type OutsideSigner, type RecordIntegrity, type ResolvedTarget, type ToolDefinitionInput } from "./integrity.js";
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

export interface RecordSignature {
  approverId: string;
  approverLabel: string;
  decidedAt: string;
  decision: "approve" | "deny";
  signer: "sample" | "webauthn" | "ed25519";
  alg: "ed25519";
  publicKey: string;
  signature: string;
  proof: WebAuthnProof | null;
}

export interface BudgetGrant {
  id: string;
  currency: string;
  tools: string[];
  windowStart: string;
  windowEnd: string;
  maxCount: number;
  maxSum: string;
  policyDigest: string;
}

export interface RecordBinding {
  rawArgsHash: string;
  actionHash: string;
  budgetRef: string | null;
  amount: string | null;
  currency: string | null;
  approvalsRequired: number;
  signatures: RecordSignature[];
  budgetGrant: BudgetGrant | null;
  integrity?: RecordIntegrity;
}

const V2_KEYS = [
  "rawArgsHash",
  "budgetRef",
  "amount",
  "currency",
  "approvalsRequired",
  "signatures",
  "budgetGrant",
] as const;

const V3_KEYS = ["toolDefinitionHash", "resolvedTargets", "targetHash", "mandateRef", "seq", "logId"] as const;

const AMOUNT = /^\d{1,12}\.\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;

export function approvalStatement(input: {
  actionHash: string;
  approverId: string;
  decision: "approve" | "deny";
  decidedAt: string;
}): string {
  return canonical({
    v: 1,
    actionHash: input.actionHash,
    approverId: input.approverId,
    decision: input.decision,
    decidedAt: input.decidedAt,
  });
}

export interface DecisionRecordDoc {
  v: 1 | 2 | 3;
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
  rawArgsHash?: string;
  budgetRef?: string | null;
  amount?: string | null;
  currency?: string | null;
  approvalsRequired?: number;
  signatures?: RecordSignature[];
  budgetGrant?: BudgetGrant | null;
  toolDefinitionHash?: string | null;
  resolvedTargets?: ResolvedTarget[];
  targetHash?: string;
  mandateRef?: string | null;
  seq?: number;
  logId?: string;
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
  binding?: RecordBinding;
  auditorPrivateKey: Uint8Array;
  outsideSigner?: OutsideSigner;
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
    approverId: input.binding?.signatures[0]?.approverId ?? input.receipt.approverRef,
    approverLabel: input.binding?.signatures[0]?.approverLabel ?? input.receipt.approverLabel,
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
    binding: input.binding,
    privateKey: input.auditorPrivateKey,
    outsideSigner: input.outsideSigner,
  });
}

export function revokeDecisionRecord(input: {
  id: string;
  prior: DecisionRecordDoc;
  at: string;
  auditorPrivateKey: Uint8Array;
  outsideSigner?: OutsideSigner;
  nextSeq?: number;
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
    binding: bindingFrom(prior.record, input.nextSeq),
    privateKey: input.auditorPrivateKey,
    outsideSigner: input.outsideSigner,
  });
}

function bindingFrom(record: DecisionRecordDoc, nextSeq?: number): RecordBinding | undefined {
  if ((record.v !== 2 && record.v !== 3) || !record.rawArgsHash || !record.signatures) return undefined;
  const binding: RecordBinding = {
    rawArgsHash: record.rawArgsHash,
    actionHash: record.actionHash,
    budgetRef: record.budgetRef ?? null,
    amount: record.amount ?? null,
    currency: record.currency ?? null,
    approvalsRequired: record.approvalsRequired ?? 0,
    signatures: record.signatures,
    budgetGrant: record.budgetGrant ?? null,
  };
  if (record.v === 3 && record.logId && record.seq && record.targetHash && record.resolvedTargets) {
    binding.integrity = {
      toolDefinitionHash: record.toolDefinitionHash ?? null,
      resolvedTargets: record.resolvedTargets,
      targetHash: record.targetHash,
      mandateRef: record.mandateRef ?? null,
      seq: nextSeq ?? record.seq + 1,
      logId: record.logId,
    };
  }
  return binding;
}

export function verifyDecisionRecord(
  value: unknown,
  options: {
    args?: Record<string, unknown>;
    namespaceId?: string;
    requireActive?: boolean;
    now?: string;
    mode?: "sample" | "production";
    resolvedTargets?: readonly ResolvedTarget[];
    tool?: ToolDefinitionInput;
    mandate?: unknown;
    canon?: CanonId;
  } = {},
): DecisionCheck {
  let canon: CanonId;
  try {
    canon = parseCanon(options.canon);
  } catch {
    return { ok: false, record: null, errors: ["canon"], callable: false };
  }
  const parsed = parseDoc(value, canon);
  if (!parsed.record) return { ok: false, record: null, errors: parsed.errors, callable: false };
  const record = parsed.record;
  const errors = [...parsed.errors];
  if (options.namespaceId && options.namespaceId !== record.namespaceId) errors.push("namespace_mismatch");
  if (options.args && !argsBound(record, options.args, canon)) errors.push("args_mismatch");
  if (options.resolvedTargets) {
    if (record.v !== 3 || !record.targetHash) errors.push("target_unbound");
    else {
      try {
        if (digest(canonical(options.resolvedTargets)) !== record.targetHash) errors.push("target_mismatch");
      } catch {
        errors.push("target_mismatch");
      }
    }
  }
  if (options.tool) {
    if (record.v !== 3 || !record.toolDefinitionHash) errors.push("tool_unbound");
    else if (toolDefinitionHash(options.tool) !== record.toolDefinitionHash) errors.push("tool_definition");
  }
  if (options.mandate) {
    if (record.v !== 3 || !record.mandateRef) errors.push("mandate_unbound");
    else {
      const mandate = verifyMandate(options.mandate);
      if (!mandate.ok || mandate.mandate.payloadHash !== record.mandateRef) errors.push("mandate_mismatch");
    }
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
  const version3 = checked.every((record) => record.v === 3 && typeof record.seq === "number" && typeof record.logId === "string");
  for (let i = 0; i < checked.length; i += 1) {
    const record = checked[i];
    if (i > 0 && record?.prevHash !== checked[i - 1]?.payloadHash) {
      return { ok: false, record: null, errors: ["chain_broken"], callable: false };
    }
    if (version3 && record && (record.seq !== i + 1 || record.logId !== checked[0]?.logId || (i === 0 && record.prevHash !== null))) {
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
  binding?: RecordBinding;
  privateKey: Uint8Array;
  outsideSigner?: OutsideSigner;
}): DecisionRecordDoc {
  const publicKey = input.outsideSigner?.publicKey ?? publicKeyHex(input.privateKey);
  if (publicKey === DEMO_AUDITOR_PUBLIC_KEY && input.synthetic !== true) throw new Error("demo_key_requires_synthetic_flag");
  const binding = input.binding;
  const integrity = binding?.integrity;
  const body = {
    v: (integrity ? 3 : binding ? 2 : 1) as 1 | 2 | 3,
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
    argsHash: binding ? binding.rawArgsHash : input.argsHash,
    actionHash: binding ? binding.actionHash : input.actionHash,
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
    ...(binding
      ? {
          rawArgsHash: binding.rawArgsHash,
          budgetRef: binding.budgetRef,
          amount: binding.amount,
          currency: binding.currency,
          approvalsRequired: binding.approvalsRequired,
          signatures: binding.signatures,
          budgetGrant: binding.budgetGrant,
        }
      : {}),
    ...(integrity
      ? {
          toolDefinitionHash: integrity.toolDefinitionHash,
          resolvedTargets: integrity.resolvedTargets,
          targetHash: integrity.targetHash,
          mandateRef: integrity.mandateRef,
          seq: integrity.seq,
          logId: integrity.logId,
        }
      : {}),
    ...(input.signer ? { signer: input.signer, proof: input.proof ?? null } : {}),
  };
  const payload = canonical(body);
  const signature = input.outsideSigner ? input.outsideSigner.sign(payload) : signText(payload, input.privateKey);
  const doc: DecisionRecordDoc = { ...body, payloadHash: digest(payload), signature };
  const check = parseDoc(doc);
  if (!check.record) throw new Error(check.errors.join(",") || "schema_invalid");
  return doc;
}

const OPTIONAL_KEYS = new Set(["signer", "proof"]);

function parseDoc(value: unknown, canon: CanonId = "jcs"): { record: DecisionRecordDoc | null; errors: string[] } {
  if (!isPlainObject(value)) return { record: null, errors: ["schema_invalid"] };
  if (value.v === 2 || value.v === 3) return parseV2(value, canon);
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
    payload = canonicalBytes(body, canon);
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

function argsBound(record: DecisionRecordDoc, args: Record<string, unknown>, canon: CanonId = "jcs"): boolean {
  if (pairMatches(record, args, canon)) return true;
  if (record.v === 2 || record.v === 3) {
    if (args.caseRef !== record.caseRef) return false;
    const rest = { ...args };
    delete rest.caseRef;
    return pairMatches(record, rest, canon);
  }
  if (typeof args.caseRef === "string") return false;
  return pairMatches(record, { ...args, caseRef: record.caseRef }, canon);
}

function pairMatches(record: DecisionRecordDoc, args: Record<string, unknown>, canon: CanonId = "jcs"): boolean {
  try {
    const argsHash = digest(canonicalBytes(args, canon));
    const action = actionHash({
      firmId: record.firmId,
      agentId: record.agentId,
      permitId: record.permitId,
      tool: record.tool,
      args,
    }, canon);
    const expected = (record.v === 2 || record.v === 3) && record.rawArgsHash ? record.rawArgsHash : record.argsHash;
    return safeEqual(argsHash, expected) && safeEqual(action, record.actionHash);
  } catch {
    return false;
  }
}

function parseV2(value: Record<string, unknown>, canon: CanonId = "jcs"): { record: DecisionRecordDoc | null; errors: string[] } {
  const version3 = value.v === 3;
  const present = Object.keys(value);
  const bound = version3 ? [...V2_KEYS, ...V3_KEYS] : [...V2_KEYS];
  const allowed = new Set<string>([...KEYS, ...bound, ...OPTIONAL_KEYS]);
  if (present.length < KEYS.length + bound.length || present.length > KEYS.length + bound.length + OPTIONAL_KEYS.size) {
    return { record: null, errors: ["schema_invalid"] };
  }
  for (const key of [...KEYS, ...bound]) {
    if (!Object.hasOwn(value, key)) return { record: null, errors: ["schema_invalid"] };
  }
  for (const key of present) {
    if (!allowed.has(key)) return { record: null, errors: ["schema_invalid"] };
  }
  if (value.kind !== "gatepass.decision" || value.alg !== "ed25519") return { record: null, errors: ["schema_invalid"] };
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
  if (typeof value.rawArgsHash !== "string" || !DIGEST.test(value.rawArgsHash) || value.rawArgsHash !== value.argsHash) {
    return { record: null, errors: ["schema_invalid"] };
  }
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
  if (!nullableDigest(value.promptHash) || !nullableDigest(value.outputHash)) return { record: null, errors: ["schema_invalid"] };
  if (value.budgetRef !== null && (typeof value.budgetRef !== "string" || !DIGEST.test(value.budgetRef))) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!amountPair(value.amount, value.currency)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.approvalsRequired !== "number" || !Number.isInteger(value.approvalsRequired) || value.approvalsRequired < 0 || value.approvalsRequired > 5) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!grantShape(value.budgetGrant)) return { record: null, errors: ["schema_invalid"] };
  if (value.budgetGrant !== null && (value.budgetRef !== null || value.approvalsRequired < 1)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (value.budgetRef !== null && (value.budgetGrant !== null || value.approvalsRequired !== 0)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (version3 && !integrityShape(value)) return { record: null, errors: ["schema_invalid"] };
  if (!signatureListOk(value)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.payloadHash !== "string" || !DIGEST.test(value.payloadHash)) return { record: null, errors: ["schema_invalid"] };
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return { record: null, errors: ["schema_invalid"] };
  const record = value as unknown as DecisionRecordDoc;
  const { signature, payloadHash, ...body } = record;
  let payload = "";
  try {
    payload = canonicalBytes(body, canon);
  } catch {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!safeEqual(digest(payload), payloadHash)) return { record: null, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, record.publicKey)) return { record: null, errors: ["signature_mismatch"] };
  if (record.publicKey === DEMO_AUDITOR_PUBLIC_KEY && record.synthetic !== true) return { record: null, errors: ["demo_key_not_synthetic"] };
  if (record.signer === "sample" && (record.synthetic !== true || record.publicKey !== DEMO_AUDITOR_PUBLIC_KEY)) {
    return { record: null, errors: ["sample_signer"] };
  }
  if ((record.signer === "webauthn" || record.signer === "ed25519") && (record.synthetic === true || record.publicKey === DEMO_AUDITOR_PUBLIC_KEY)) {
    return { record: null, errors: ["sample_key"] };
  }
  const signed = approverSignaturesOk(record);
  if (!signed.ok) return { record: null, errors: [signed.error] };
  return { record, errors: [] };
}

function amountPair(amount: unknown, currency: unknown): boolean {
  if (amount === null && currency === null) return true;
  return typeof amount === "string" && AMOUNT.test(amount) && typeof currency === "string" && CURRENCY.test(currency);
}

function grantShape(value: unknown): boolean {
  if (value === null) return true;
  if (!isPlainObject(value)) return false;
  const keys = ["id", "currency", "tools", "windowStart", "windowEnd", "maxCount", "maxSum", "policyDigest"];
  if (Object.keys(value).length !== keys.length) return false;
  for (const key of keys) if (!Object.hasOwn(value, key)) return false;
  if (typeof value.id !== "string" || !/^[a-z0-9_]{2,64}$/.test(value.id)) return false;
  if (typeof value.currency !== "string" || !CURRENCY.test(value.currency)) return false;
  if (!Array.isArray(value.tools) || value.tools.length === 0 || value.tools.length > 32) return false;
  if (value.tools.some((tool) => typeof tool !== "string" || !TOOL_NAME.test(tool))) return false;
  if (typeof value.windowStart !== "string" || !ISO_UTC.test(value.windowStart)) return false;
  if (typeof value.windowEnd !== "string" || !ISO_UTC.test(value.windowEnd)) return false;
  if (typeof value.maxCount !== "number" || !Number.isInteger(value.maxCount) || value.maxCount < 1 || value.maxCount > 10_000) return false;
  if (typeof value.maxSum !== "string" || !AMOUNT.test(value.maxSum)) return false;
  if (typeof value.policyDigest !== "string" || !DIGEST.test(value.policyDigest)) return false;
  return true;
}

function signatureListOk(value: Record<string, unknown>): boolean {
  const required = value.approvalsRequired;
  const signatures = value.signatures;
  if (!Array.isArray(signatures) || typeof required !== "number") return false;
  if (required === 0) return signatures.length === 0 && !Object.hasOwn(value, "signer");
  if (signatures.length < required || signatures.length > 5) return false;
  if (!Object.hasOwn(value, "signer")) return false;
  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const item of signatures) {
    if (!signatureShape(item)) return false;
    const identity = item.signer === "webauthn" && item.proof ? `webauthn:${item.proof.publicKey}` : `ed25519:${item.publicKey}`;
    if (ids.has(item.approverId) || keys.has(identity)) return false;
    ids.add(item.approverId);
    keys.add(identity);
    if (value.result === "denied" && item.decision !== "deny") return false;
    if (value.result !== "denied" && value.result !== "revoked" && item.decision !== "approve") return false;
  }
  const first = signatures[0];
  if (!first) return false;
  if (value.signer !== first.signer) return false;
  if (value.approverId !== first.approverId || value.approverLabel !== first.approverLabel) return false;
  try {
    if (canonical(value.proof ?? null) !== canonical(first.proof)) return false;
  } catch {
    return false;
  }
  return true;
}

function signatureShape(value: unknown): value is RecordSignature {
  if (!isPlainObject(value)) return false;
  const keys = ["approverId", "approverLabel", "decidedAt", "decision", "signer", "alg", "publicKey", "signature", "proof"];
  if (Object.keys(value).length !== keys.length) return false;
  for (const key of keys) if (!Object.hasOwn(value, key)) return false;
  if (typeof value.approverId !== "string" || !LOWER_ID.test(value.approverId)) return false;
  if (typeof value.approverLabel !== "string" || !LABEL.test(value.approverLabel)) return false;
  if (typeof value.decidedAt !== "string" || !ISO_UTC.test(value.decidedAt)) return false;
  if (value.decision !== "approve" && value.decision !== "deny") return false;
  if (value.signer !== "sample" && value.signer !== "webauthn" && value.signer !== "ed25519") return false;
  if (value.alg !== "ed25519") return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  if (value.signer === "webauthn") return isWebAuthnProof(value.proof);
  return value.proof === null;
}

function approverSignaturesOk(record: DecisionRecordDoc): { ok: true } | { ok: false; error: string } {
  for (const item of record.signatures ?? []) {
    const statement = approvalStatement({
      actionHash: record.actionHash,
      approverId: item.approverId,
      decision: item.decision,
      decidedAt: item.decidedAt,
    });
    if (!verifyText(statement, item.signature, item.publicKey)) return { ok: false, error: "signature_mismatch" };
    if (item.signer === "webauthn") {
      if (!item.proof || !verifyWebAuthnAssertion(item.proof, record.actionHash).ok) return { ok: false, error: "proof_invalid" };
    }
  }
  if (record.signer === "webauthn") {
    if (!record.proof || !verifyWebAuthnAssertion(record.proof, record.actionHash).ok) return { ok: false, error: "proof_invalid" };
  }
  return { ok: true };
}
