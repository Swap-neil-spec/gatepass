import { actionHash, argsHash, type ExactAction } from "./action.js";
import { canonicalBytes, parseCanon, type CanonId } from "./canon.js";
import { digest, publicKeyHex, safeEqual, signText, verifyText } from "./crypto.js";
import { jcs } from "./jcs.js";

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{4,80}$/;
const LOWER_ID = /^[a-z0-9_-]{3,64}$/;
const TOOL_NAME = /^[a-z0-9_]{2,64}$/;
const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const LABEL = /^[A-Za-z0-9 .(),'-]{2,80}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const PUBLIC_KEY = /^[0-9a-f]{64}$/;
const SIGNATURE = /^[0-9a-f]{128}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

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

export type Verdict = "Valid" | "Tampered" | "Revoked" | "Rejected";

export interface DecisionRecord {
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
  presence: "webauthn_local" | "ed25519_local";
  revokeStatus: "active" | "revoked";
  result: "recorded" | "denied" | "revoked";
  receiptId: string;
  receiptHash: string;
  prevHash: string | null;
  at: string;
  synthetic: false;
  modelVersion: null;
  promptHash: null;
  outputHash: null;
  alg: "ed25519";
  publicKey: string;
  payloadHash: string;
  signature: string;
}

export interface VerifyOptions {
  args?: Record<string, unknown>;
  /** Payload hashes whose authority has been withdrawn. The signature is still checked. */
  revokedPayloads?: readonly string[];
  /**
   * Canonical form used when the record was signed. New records use JCS.
   * A record whose bytes differ from JCS verifies only when this is
   * "legacy-sorted-json". There is no silent fallback.
   */
  canon?: CanonId;
}

export interface VerifyResult {
  status: Verdict;
  signatureOk: boolean;
  errors: string[];
  id: string | null;
}

export interface IssueDecisionInput {
  id: string;
  receiptId: string;
  action: ExactAction;
  caseRef: string;
  approverId: string;
  approverLabel: string;
  decision: "approve" | "deny";
  at: string;
  privateKey: Uint8Array;
  namespaceId: string;
  profileId: string;
  playbookId: string;
  playbookVersion: string;
  policyId: string;
  policyVersion: string;
  prevHash?: string | null;
  presence?: DecisionRecord["presence"];
  revokeStatus?: "active" | "revoked";
}

export function issueDecision(input: IssueDecisionInput): DecisionRecord {
  assertId(input.id, "id");
  assertId(input.receiptId, "receipt_id");
  assertLower(input.action.firmId, "firm");
  assertLower(input.action.agentId, "agent");
  assertId(input.action.permitId, "permit");
  if (!TOOL_NAME.test(input.action.tool)) throw new Error("tool");
  if (!CASE_REF.test(input.caseRef)) throw new Error("case_ref");
  if (Object.hasOwn(input.action.args, "caseRef")) throw new Error("case_ref_in_args");
  if (!LOWER_ID.test(input.approverId)) throw new Error("approver");
  if (!LABEL.test(input.approverLabel)) throw new Error("approver_label");
  if (!ISO_UTC.test(input.at)) throw new Error("time");
  assertLower(input.namespaceId, "namespace");
  assertId(input.profileId, "profile");
  assertId(input.playbookId, "playbook");
  assertLower(input.policyId, "policy");
  if (!DATE.test(input.playbookVersion) || !DATE.test(input.policyVersion)) throw new Error("version");
  const hashed = actionHash(input.action);
  const args = argsHash(input.action.args);
  const statement = jcs({
    v: 1,
    actionHash: hashed,
    approverId: input.approverId,
    decision: input.decision,
    decidedAt: input.at,
  });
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
    firmId: input.action.firmId,
    agentId: input.action.agentId,
    permitId: input.action.permitId,
    tool: input.action.tool,
    caseRef: input.caseRef,
    argsHash: args,
    actionHash: hashed,
    approverId: input.approverId,
    approverLabel: input.approverLabel,
    presence: input.presence ?? "webauthn_local",
    revokeStatus: input.revokeStatus ?? (input.decision === "approve" ? "active" : "active"),
    result: input.revokeStatus === "revoked" ? ("revoked" as const) : input.decision === "approve" ? ("recorded" as const) : ("denied" as const),
    receiptId: input.receiptId,
    receiptHash: digest(statement),
    prevHash: input.prevHash ?? null,
    at: input.at,
    synthetic: false as const,
    modelVersion: null,
    promptHash: null,
    outputHash: null,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(input.privateKey),
  };
  const payload = jcs(body);
  const signature = signText(payload, input.privateKey);
  return { ...body, payloadHash: digest(payload), signature };
}

export function verifyDecision(value: unknown, options: VerifyOptions = {}): VerifyResult {
  let canon: CanonId;
  try {
    canon = parseCanon(options.canon);
  } catch {
    return { status: "Tampered", signatureOk: false, errors: ["canon"], id: null };
  }
  const parsed = parse(value, canon);
  if (!parsed.record) return { status: "Tampered", signatureOk: false, errors: parsed.errors, id: null };
  const record = parsed.record;
  const errors: string[] = [];
  if (options.args && !argsMatch(record, options.args, canon)) errors.push("args_mismatch");
  if (record.approverId !== null && record.approverId === record.agentId) errors.push("same_party");
  const listed = options.revokedPayloads?.includes(record.payloadHash) ?? false;
  const revoked = record.revokeStatus === "revoked" || record.result === "revoked" || listed;
  if (errors.includes("same_party")) return { status: "Rejected", signatureOk: true, errors, id: record.id };
  if (errors.includes("args_mismatch")) return { status: "Tampered", signatureOk: true, errors, id: record.id };
  if (revoked) return { status: "Revoked", signatureOk: true, errors, id: record.id };
  return { status: "Valid", signatureOk: true, errors, id: record.id };
}

function argsMatch(record: DecisionRecord, args: Record<string, unknown>, canon: CanonId): boolean {
  try {
    if (Object.hasOwn(args, "caseRef")) return false;
    const action = actionHash({
      firmId: record.firmId,
      agentId: record.agentId,
      permitId: record.permitId,
      tool: record.tool,
      args,
    }, canon);
    return safeEqual(argsHash(args, canon), record.argsHash) && safeEqual(action, record.actionHash);
  } catch {
    return false;
  }
}

function parse(value: unknown, canon: CanonId): { record: DecisionRecord | null; errors: string[] } {
  if (!isPlain(value)) return { record: null, errors: ["schema_invalid"] };
  const present = Object.keys(value);
  if (present.length !== KEYS.length) return { record: null, errors: ["schema_invalid"] };
  for (const key of KEYS) {
    if (!Object.hasOwn(value, key)) return { record: null, errors: ["schema_invalid"] };
  }
  if (value.v !== 1 || value.kind !== "gatepass.decision" || value.alg !== "ed25519") {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.id, OPAQUE_ID) || !text(value.namespaceId, LOWER_ID) || !text(value.profileId, OPAQUE_ID)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.playbookId, OPAQUE_ID) || !text(value.policyId, LOWER_ID)) return { record: null, errors: ["schema_invalid"] };
  if (!text(value.playbookVersion, DATE) || !text(value.policyVersion, DATE)) return { record: null, errors: ["schema_invalid"] };
  if (!text(value.firmId, LOWER_ID) || !text(value.agentId, LOWER_ID) || !text(value.permitId, OPAQUE_ID)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.tool, TOOL_NAME) || !text(value.caseRef, CASE_REF)) return { record: null, errors: ["schema_invalid"] };
  if (!text(value.argsHash, DIGEST) || !text(value.actionHash, DIGEST)) return { record: null, errors: ["schema_invalid"] };
  if (!(value.approverId === null || text(value.approverId, LOWER_ID))) return { record: null, errors: ["schema_invalid"] };
  if (!(value.approverLabel === null || text(value.approverLabel, LABEL))) return { record: null, errors: ["schema_invalid"] };
  if (value.presence !== "webauthn_local" && value.presence !== "ed25519_local") {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (value.revokeStatus !== "active" && value.revokeStatus !== "revoked") return { record: null, errors: ["schema_invalid"] };
  if (value.result !== "recorded" && value.result !== "denied" && value.result !== "revoked") {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.receiptId, OPAQUE_ID) || !text(value.receiptHash, DIGEST)) return { record: null, errors: ["schema_invalid"] };
  if (value.prevHash !== null && !text(value.prevHash, DIGEST)) return { record: null, errors: ["schema_invalid"] };
  if (!text(value.at, ISO_UTC) || value.synthetic !== false) return { record: null, errors: ["schema_invalid"] };
  if (value.modelVersion !== null || value.promptHash !== null || value.outputHash !== null) {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!text(value.publicKey, PUBLIC_KEY) || !text(value.payloadHash, DIGEST) || !text(value.signature, SIGNATURE)) {
    return { record: null, errors: ["schema_invalid"] };
  }
  const record = value as unknown as DecisionRecord;
  const { signature, payloadHash, ...body } = record;
  let payload = "";
  try {
    payload = canonicalBytes(body, canon);
  } catch {
    return { record: null, errors: ["schema_invalid"] };
  }
  if (!safeEqual(digest(payload), payloadHash)) return { record: null, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, record.publicKey)) return { record: null, errors: ["signature_mismatch"] };
  return { record, errors: [] };
}

function assertId(value: string, code: string): void {
  if (!OPAQUE_ID.test(value)) throw new Error(code);
}

function assertLower(value: string, code: string): void {
  if (!LOWER_ID.test(value)) throw new Error(code);
}

function text(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
