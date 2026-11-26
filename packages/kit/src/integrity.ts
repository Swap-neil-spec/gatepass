import { canonical } from "./canonical.js";
import { digest, signText, verifyText } from "./crypto.js";
import { DIGEST, ISO_UTC, LABEL, LOWER_ID, OPAQUE_ID, PUBLIC_KEY, SIGNATURE, TOOL_NAME, isPlainObject } from "./shape.js";
import { isWebAuthnProof, verifyWebAuthnAssertion, type WebAuthnProof } from "./webauthn.js";

const AMOUNT = /^\d{1,12}\.\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
const TARGET_KEY = /^[a-z0-9_.]{1,64}$/;
const LIMIT_KEY = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const COMMIT = /^[0-9a-f]{40}$/;

export interface ResolvedTarget {
  key: string;
  input: string;
  resolved: string;
}

export interface RecordIntegrity {
  toolDefinitionHash: string | null;
  resolvedTargets: ResolvedTarget[];
  targetHash: string;
  mandateRef: string | null;
  seq: number;
  logId: string;
}

export interface ToolDefinitionInput {
  name: string;
  description?: unknown;
  inputSchema?: unknown;
}

export interface ArgumentLimit {
  key: string;
  op: "eq" | "max" | "prefix";
  value: string;
}

export interface ToolDefinitionPin {
  tool: string;
  hash: string;
}

export interface MandateTerms {
  v: 1;
  kind: "gatepass.mandate";
  id: string;
  tools: string[];
  currency: string | null;
  maxAmount: string | null;
  maxCount: number;
  expiresAt: string;
  argumentLimits: ArgumentLimit[];
  pathPrefixes: string[];
  toolDefinitionHashes: ToolDefinitionPin[];
  approverId: string;
  approverLabel: string;
}

export interface SignedMandate extends MandateTerms {
  signer: "sample" | "webauthn" | "ed25519";
  proof: WebAuthnProof | null;
  alg: "ed25519";
  publicKey: string;
  payloadHash: string;
  signature: string;
}

export type MandateGap = "tool" | "amount" | "currency" | "count" | "expired" | "path" | "definition" | "argument";

export interface MandateCall {
  tool: string;
  args: Record<string, unknown>;
  amount: string | null;
  currency: string | null;
  resolvedTargets: readonly ResolvedTarget[];
  toolDefinitionHash: string | null;
  nowMs: number;
  usedCount: number;
}

export interface CheckpointBody {
  v: 1;
  kind: "gatepass.checkpoint";
  logId: string;
  seq: number;
  head: string;
  first: string;
  prevCheckpoint: string | null;
  at: string;
}

export interface SignedCheckpoint extends CheckpointBody {
  alg: "ed25519";
  publicKey: string;
  payloadHash: string;
  signature: string;
}

export interface WitnessProof {
  v: 1;
  kind: "gatepass.witness";
  witness: "file" | "git" | "rekor" | "rfc3161";
  checkpointHash: string;
  body: Record<string, unknown>;
}

export interface OutsideSigner {
  publicKey: string;
  sign(payload: string): string;
}

const V3_FIELD_NAMES = ["logId", "mandateRef", "resolvedTargets", "seq", "targetHash", "toolDefinitionHash"] as const;

export const V3_FIELDS: readonly string[] = V3_FIELD_NAMES;

export function toolDefinitionHash(tool: ToolDefinitionInput): string | null {
  try {
    return digest(canonical({
      name: tool.name,
      description: typeof tool.description === "string" ? tool.description : "",
      inputSchema: tool.inputSchema === undefined ? null : tool.inputSchema,
    }));
  } catch {
    return null;
  }
}

export function targetHash(targets: readonly ResolvedTarget[]): string {
  return digest(canonical(targets));
}

export function mandateTermsHash(terms: MandateTerms): string {
  return digest(canonical(terms));
}

export function signMandate(terms: MandateTerms, input: {
  signer: SignedMandate["signer"];
  proof: WebAuthnProof | null;
  publicKey: string;
  privateKey: Uint8Array;
}): SignedMandate {
  if (input.signer === "webauthn") {
    if (!input.proof || !verifyWebAuthnAssertion(input.proof, mandateTermsHash(terms)).ok) {
      throw new Error("mandate_proof");
    }
  } else if (input.proof !== null) {
    throw new Error("mandate_proof");
  }
  const body = {
    ...terms,
    signer: input.signer,
    proof: input.proof,
    alg: "ed25519" as const,
    publicKey: input.publicKey,
  };
  const payload = canonical(body);
  return { ...body, payloadHash: digest(payload), signature: signText(payload, input.privateKey) };
}

export function verifyMandate(value: unknown): { ok: true; mandate: SignedMandate } | { ok: false; errors: string[] } {
  if (!mandateShape(value)) return { ok: false, errors: ["mandate_invalid"] };
  const mandate = value;
  const { signature, payloadHash, ...body } = mandate;
  let payload = "";
  try {
    payload = canonical(body);
  } catch {
    return { ok: false, errors: ["mandate_invalid"] };
  }
  if (digest(payload) !== payloadHash) return { ok: false, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, mandate.publicKey)) return { ok: false, errors: ["signature_mismatch"] };
  if (mandate.signer === "webauthn") {
    if (!mandate.proof || !verifyWebAuthnAssertion(mandate.proof, mandateTermsHash(termsOf(mandate))).ok) {
      return { ok: false, errors: ["proof_invalid"] };
    }
  }
  return { ok: true, mandate };
}

export function mandateGap(mandate: MandateTerms, call: MandateCall): MandateGap | null {
  if (!Number.isFinite(call.nowMs) || call.nowMs >= Date.parse(mandate.expiresAt)) return "expired";
  if (!mandate.tools.includes(call.tool)) return "tool";
  const pin = mandate.toolDefinitionHashes.find((item) => item.tool === call.tool);
  if (pin && pin.hash !== call.toolDefinitionHash) return "definition";
  if (mandate.pathPrefixes.length > 0) {
    if (call.resolvedTargets.length === 0) return "path";
    if (call.resolvedTargets.some((target) => !prefixCovers(mandate.pathPrefixes, target.resolved))) return "path";
  }
  for (const limit of mandate.argumentLimits) {
    if (!limitHolds(limit, call.args[limit.key])) return "argument";
  }
  if (mandate.currency && call.currency && mandate.currency !== call.currency) return "currency";
  if (mandate.maxAmount && call.amount) {
    const cap = majorToMinor(mandate.maxAmount);
    const amount = majorToMinor(call.amount);
    if (cap === null || amount === null || amount > cap) return "amount";
  }
  if (call.usedCount >= mandate.maxCount) return "count";
  return null;
}

export function signCheckpoint(body: CheckpointBody, signer: OutsideSigner): SignedCheckpoint {
  const signed = { ...body, alg: "ed25519" as const, publicKey: signer.publicKey };
  const payload = canonical(signed);
  return { ...signed, payloadHash: digest(payload), signature: signer.sign(payload) };
}

export function verifyCheckpoint(value: unknown): { ok: true; checkpoint: SignedCheckpoint } | { ok: false; errors: string[] } {
  if (!checkpointShape(value)) return { ok: false, errors: ["checkpoint_invalid"] };
  const checkpoint = value;
  const { signature, payloadHash, ...body } = checkpoint;
  let payload = "";
  try {
    payload = canonical(body);
  } catch {
    return { ok: false, errors: ["checkpoint_invalid"] };
  }
  if (digest(payload) !== payloadHash) return { ok: false, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, checkpoint.publicKey)) return { ok: false, errors: ["signature_mismatch"] };
  return { ok: true, checkpoint };
}

export interface ChainRecord {
  v?: number;
  seq?: number;
  logId?: string;
  prevHash: string | null;
  payloadHash: string;
}

export function verifyWitnessedChain(input: {
  records: readonly ChainRecord[];
  checkpoint: unknown;
  proof: unknown;
}): { ok: boolean; errors: string[] } {
  const checkpoint = verifyCheckpoint(input.checkpoint);
  if (!checkpoint.ok) return checkpoint;
  const proof = verifyWitnessProof(input.proof, checkpoint.checkpoint);
  if (!proof.ok) return proof;
  const records = input.records;
  if (records.length === 0) return { ok: false, errors: ["truncated"] };
  if (checkpoint.checkpoint.seq !== records.length) return { ok: false, errors: ["truncated"] };
  const first = records[0];
  const head = records[records.length - 1];
  if (!first || !head) return { ok: false, errors: ["truncated"] };
  if (checkpoint.checkpoint.first !== first.payloadHash || checkpoint.checkpoint.head !== head.payloadHash) {
    return { ok: false, errors: ["head_mismatch"] };
  }
  if (checkpoint.checkpoint.logId !== first.logId) return { ok: false, errors: ["log_mismatch"] };
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i];
    if (!record) return { ok: false, errors: ["chain_broken"] };
    if (record.logId !== checkpoint.checkpoint.logId) return { ok: false, errors: ["log_mismatch"] };
    if (record.seq !== i + 1) return { ok: false, errors: ["chain_broken"] };
    if (i === 0 && record.prevHash !== null) return { ok: false, errors: ["chain_broken"] };
    if (i > 0 && record.prevHash !== records[i - 1]?.payloadHash) return { ok: false, errors: ["chain_broken"] };
  }
  return { ok: true, errors: [] };
}

export function verifyWitnessProof(value: unknown, checkpoint: SignedCheckpoint): { ok: true } | { ok: false; errors: string[] } {
  if (!isPlainObject(value)) return { ok: false, errors: ["witness_invalid"] };
  if (value.v !== 1 || value.kind !== "gatepass.witness") return { ok: false, errors: ["witness_invalid"] };
  if (value.witness !== "file" && value.witness !== "git" && value.witness !== "rekor" && value.witness !== "rfc3161") {
    return { ok: false, errors: ["witness_invalid"] };
  }
  if (value.checkpointHash !== checkpoint.payloadHash) return { ok: false, errors: ["witness_mismatch"] };
  const body = value.body;
  if (!isPlainObject(body)) return { ok: false, errors: ["witness_invalid"] };
  if (value.witness === "file") {
    const embedded = verifyCheckpoint(body.checkpoint);
    if (!embedded.ok || embedded.checkpoint.payloadHash !== checkpoint.payloadHash) return { ok: false, errors: ["witness_mismatch"] };
    return { ok: true };
  }
  if (value.witness === "git") {
    if (typeof body.commit !== "string" || !COMMIT.test(body.commit)) return { ok: false, errors: ["witness_invalid"] };
    if (body.head !== checkpoint.payloadHash) return { ok: false, errors: ["witness_mismatch"] };
    return { ok: true };
  }
  if (value.witness === "rekor") {
    if (typeof body.uuid !== "string" || body.uuid.length < 8 || body.uuid.length > 128) return { ok: false, errors: ["witness_invalid"] };
    if (body.hash !== checkpoint.payloadHash.slice("sha256:".length)) return { ok: false, errors: ["witness_mismatch"] };
    return { ok: true };
  }
  if (typeof body.token !== "string" || body.token.length < 16 || body.token.length > 200_000) {
    return { ok: false, errors: ["witness_invalid"] };
  }
  const token = decodeToken(body.token);
  const raw = checkpoint.payloadHash.slice("sha256:".length);
  if (!token || !token.includes(raw)) return { ok: false, errors: ["witness_mismatch"] };
  return { ok: true };
}

export function integrityShape(value: Record<string, unknown>): boolean {
  if (!(value.toolDefinitionHash === null || (typeof value.toolDefinitionHash === "string" && DIGEST.test(value.toolDefinitionHash)))) {
    return false;
  }
  if (!Array.isArray(value.resolvedTargets) || value.resolvedTargets.length > 32) return false;
  if (value.resolvedTargets.some((item) => !targetItem(item))) return false;
  if (typeof value.targetHash !== "string" || !DIGEST.test(value.targetHash)) return false;
  try {
    if (digest(canonical(value.resolvedTargets)) !== value.targetHash) return false;
  } catch {
    return false;
  }
  if (!(value.mandateRef === null || (typeof value.mandateRef === "string" && DIGEST.test(value.mandateRef)))) return false;
  if (typeof value.seq !== "number" || !Number.isInteger(value.seq) || value.seq < 1 || value.seq > 1_000_000) return false;
  if (typeof value.logId !== "string" || !OPAQUE_ID.test(value.logId)) return false;
  return true;
}

function termsOf(mandate: SignedMandate): MandateTerms {
  return {
    v: 1,
    kind: "gatepass.mandate",
    id: mandate.id,
    tools: mandate.tools,
    currency: mandate.currency,
    maxAmount: mandate.maxAmount,
    maxCount: mandate.maxCount,
    expiresAt: mandate.expiresAt,
    argumentLimits: mandate.argumentLimits,
    pathPrefixes: mandate.pathPrefixes,
    toolDefinitionHashes: mandate.toolDefinitionHashes,
    approverId: mandate.approverId,
    approverLabel: mandate.approverLabel,
  };
}

function mandateShape(value: unknown): value is SignedMandate {
  if (!isPlainObject(value)) return false;
  const keys = [
    "alg", "approverId", "approverLabel", "argumentLimits", "currency", "expiresAt", "id", "kind",
    "maxAmount", "maxCount", "pathPrefixes", "payloadHash", "proof", "publicKey", "signature",
    "signer", "toolDefinitionHashes", "tools", "v",
  ];
  if (Object.keys(value).length !== keys.length) return false;
  for (const key of keys) if (!Object.hasOwn(value, key)) return false;
  if (value.v !== 1 || value.kind !== "gatepass.mandate" || value.alg !== "ed25519") return false;
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return false;
  if (!stringList(value.tools, TOOL_NAME, 1, 32)) return false;
  if (!sortedUnique(value.tools as string[])) return false;
  if (!(value.currency === null || (typeof value.currency === "string" && CURRENCY.test(value.currency)))) return false;
  if (!(value.maxAmount === null || (typeof value.maxAmount === "string" && AMOUNT.test(value.maxAmount)))) return false;
  if ((value.maxAmount === null) !== (value.currency === null)) return false;
  if (typeof value.maxCount !== "number" || !Number.isInteger(value.maxCount) || value.maxCount < 1 || value.maxCount > 10_000) return false;
  if (typeof value.expiresAt !== "string" || !ISO_UTC.test(value.expiresAt)) return false;
  if (!Array.isArray(value.argumentLimits) || value.argumentLimits.length > 32) return false;
  if (value.argumentLimits.some((item) => !limitItem(item))) return false;
  if (!stringList(value.pathPrefixes, /^[^\u0000]{1,4096}$/, 0, 32)) return false;
  if (!Array.isArray(value.toolDefinitionHashes) || value.toolDefinitionHashes.length > 32) return false;
  if (value.toolDefinitionHashes.some((item) => !pinItem(item))) return false;
  if (typeof value.approverId !== "string" || !LOWER_ID.test(value.approverId)) return false;
  if (typeof value.approverLabel !== "string" || !LABEL.test(value.approverLabel)) return false;
  if (value.signer !== "sample" && value.signer !== "webauthn" && value.signer !== "ed25519") return false;
  if (value.signer === "webauthn") {
    if (!isWebAuthnProof(value.proof)) return false;
  } else if (value.proof !== null) return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.payloadHash !== "string" || !DIGEST.test(value.payloadHash)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  return true;
}

function checkpointShape(value: unknown): value is SignedCheckpoint {
  if (!isPlainObject(value)) return false;
  const keys = ["alg", "at", "first", "head", "kind", "logId", "payloadHash", "prevCheckpoint", "publicKey", "seq", "signature", "v"];
  if (Object.keys(value).length !== keys.length) return false;
  for (const key of keys) if (!Object.hasOwn(value, key)) return false;
  if (value.v !== 1 || value.kind !== "gatepass.checkpoint" || value.alg !== "ed25519") return false;
  if (typeof value.logId !== "string" || !OPAQUE_ID.test(value.logId)) return false;
  if (typeof value.seq !== "number" || !Number.isInteger(value.seq) || value.seq < 1 || value.seq > 1_000_000) return false;
  if (typeof value.head !== "string" || !DIGEST.test(value.head)) return false;
  if (typeof value.first !== "string" || !DIGEST.test(value.first)) return false;
  if (!(value.prevCheckpoint === null || (typeof value.prevCheckpoint === "string" && DIGEST.test(value.prevCheckpoint)))) return false;
  if (typeof value.at !== "string" || !ISO_UTC.test(value.at)) return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.payloadHash !== "string" || !DIGEST.test(value.payloadHash)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  return true;
}

function targetItem(value: unknown): value is ResolvedTarget {
  if (!isPlainObject(value) || Object.keys(value).length !== 3) return false;
  if (typeof value.key !== "string" || !TARGET_KEY.test(value.key)) return false;
  if (typeof value.input !== "string" || typeof value.resolved !== "string") return false;
  if (value.input.length < 1 || value.input.length > 4096 || value.resolved.length < 1 || value.resolved.length > 4096) return false;
  if (value.input.includes("\0") || value.resolved.includes("\0")) return false;
  return true;
}

function limitItem(value: unknown): value is ArgumentLimit {
  if (!isPlainObject(value) || Object.keys(value).length !== 3) return false;
  if (typeof value.key !== "string" || !LIMIT_KEY.test(value.key)) return false;
  if (value.op !== "eq" && value.op !== "max" && value.op !== "prefix") return false;
  if (typeof value.value !== "string" || value.value.length < 1 || value.value.length > 256) return false;
  return true;
}

function pinItem(value: unknown): value is ToolDefinitionPin {
  if (!isPlainObject(value) || Object.keys(value).length !== 2) return false;
  return typeof value.tool === "string" && TOOL_NAME.test(value.tool) && typeof value.hash === "string" && DIGEST.test(value.hash);
}

function stringList(value: unknown, pattern: RegExp, min: number, max: number): boolean {
  if (!Array.isArray(value) || value.length < min || value.length > max) return false;
  return value.every((item) => typeof item === "string" && pattern.test(item));
}

function sortedUnique(values: readonly string[]): boolean {
  for (let i = 1; i < values.length; i += 1) {
    const prev = values[i - 1];
    const curr = values[i];
    if (prev === undefined || curr === undefined || prev >= curr) return false;
  }
  return true;
}

function prefixCovers(prefixes: readonly string[], resolved: string): boolean {
  return prefixes.some((prefix) => resolved === prefix || resolved.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`));
}

function limitHolds(limit: ArgumentLimit, value: unknown): boolean {
  if (typeof value !== "string") return false;
  if (limit.op === "eq") return value === limit.value;
  if (limit.op === "prefix") return value.startsWith(limit.value);
  const cap = majorToMinor(limit.value);
  const amount = majorToMinor(value);
  return cap !== null && amount !== null && amount <= cap;
}

function majorToMinor(value: string): bigint | null {
  const match = /^(\d{1,12})\.(\d{2})$/.exec(value);
  if (!match?.[1] || !match[2]) return null;
  return BigInt(match[1]) * 100n + BigInt(match[2]);
}

function decodeToken(value: string): string | null {
  try {
    return Buffer.from(value, "base64").toString("hex");
  } catch {
    return null;
  }
}
