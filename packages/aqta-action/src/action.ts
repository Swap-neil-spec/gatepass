import {
  canonical,
  demoPrivateKey,
  demoPublicKey,
  digest,
  signText,
  verifyDecisionRecord,
  verifyText,
  type DecisionRecordDoc,
} from "@gatepass/kit";

const HEX64 = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const SESSION = /^[A-Za-z0-9._:-]{1,80}$/;
const KEYS = [
  "action_id",
  "agent",
  "args_hash",
  "intent_hash",
  "org_id",
  "outcome",
  "policy_applied",
  "public_key",
  "session_id",
  "signature",
  "timestamp",
  "tool",
  "v",
] as const;

export interface ActionRecord {
  v: "action-1";
  action_id: string;
  org_id: string;
  session_id: string;
  intent_hash: string;
  agent: string;
  tool: string;
  args_hash: string;
  outcome: "ALLOWED" | "BLOCKED";
  policy_applied: string[];
  timestamp: string;
  public_key: string;
  signature: string;
}

export interface ActionRead {
  ok: boolean;
  record: ActionRecord | null;
  errors: string[];
  trust: "pinned";
}

export function decisionToAction(
  record: unknown,
  options: { sessionId?: string; args?: Record<string, unknown> } = {},
): ActionRecord {
  const check = verifyDecisionRecord(record);
  if (!check.ok || !check.record) throw new Error("decision_not_verifiable");
  const doc = check.record;
  if (options.args && digest(canonical(options.args)) !== doc.argsHash) throw new Error("args_hash_mismatch");
  const sessionId = options.sessionId ?? "";
  if (sessionId !== "" && !SESSION.test(sessionId)) throw new Error("session_shape");
  if (!STAMP.test(doc.at)) throw new Error("timestamp_shape");
  const unsigned = {
    v: "action-1" as const,
    action_id: mapActionId(doc.id),
    org_id: doc.firmId,
    session_id: sessionId,
    intent_hash: intentHash(doc, sessionId),
    agent: doc.agentId,
    tool: doc.tool,
    args_hash: bareHash(doc.argsHash, "args_hash_shape"),
    outcome: outcomeOf(doc),
    policy_applied: policyApplied(doc),
    timestamp: doc.at,
    public_key: bytesToBase64Url(hexToBytes(demoPublicKey("auditor"))),
  };
  const payload = canonicalAction(unsigned);
  const signature = bytesToBase64Url(hexToBytes(signText(payload, demoPrivateKey("auditor"))));
  const signed: ActionRecord = { ...unsigned, signature };
  const read = readActionRecord(signed, { profile: "action-1", pin: unsigned.public_key });
  if (!read.ok) throw new Error(read.errors[0] ?? "action_invalid");
  return signed;
}

export function readActionRecord(value: unknown, options: { profile: "action-1"; pin: string }): ActionRead {
  if (options.profile !== "action-1") return fail(["profile_required"]);
  if (!isPlain(value)) return fail(["action_shape"]);
  for (const key of Object.keys(value)) {
    if (!KEYS.includes(key as (typeof KEYS)[number])) return fail(["action_unknown_field"]);
  }
  for (const key of KEYS) {
    if (!Object.hasOwn(value, key)) return fail(["action_shape"]);
  }
  if (value.v !== "action-1") return fail(["action_shape"]);
  if (typeof value.action_id !== "string" || !UUID.test(value.action_id)) return fail(["action_shape"]);
  if (!text(value.org_id, 80) || !text(value.tool, 256)) return fail(["action_shape"]);
  if (typeof value.session_id !== "string" || value.session_id.length > 80) return fail(["action_shape"]);
  if (typeof value.agent !== "string" || value.agent.length > 80) return fail(["action_shape"]);
  if (typeof value.intent_hash !== "string" || (value.intent_hash !== "" && !HEX64.test(value.intent_hash))) return fail(["action_shape"]);
  if (typeof value.args_hash !== "string" || !HEX64.test(value.args_hash)) return fail(["action_shape"]);
  if (value.outcome !== "ALLOWED" && value.outcome !== "BLOCKED") return fail(["action_shape"]);
  if (!sortedStrings(value.policy_applied)) return fail(["action_shape"]);
  if (typeof value.timestamp !== "string" || !STAMP.test(value.timestamp)) return fail(["action_shape"]);
  if (typeof value.public_key !== "string" || typeof value.signature !== "string") return fail(["action_shape"]);
  if (value.session_id === "" && value.intent_hash !== "") return fail(["intent_without_session"]);
  const record: ActionRecord = {
    v: "action-1",
    action_id: value.action_id,
    org_id: value.org_id,
    session_id: value.session_id,
    intent_hash: value.intent_hash,
    agent: value.agent,
    tool: value.tool,
    args_hash: value.args_hash,
    outcome: value.outcome,
    policy_applied: value.policy_applied,
    timestamp: value.timestamp,
    public_key: value.public_key,
    signature: value.signature,
  };
  let pinned: Uint8Array;
  let embedded: Uint8Array;
  let signature: Uint8Array;
  try {
    pinned = base64UrlToBytes(options.pin);
    embedded = base64UrlToBytes(record.public_key);
    signature = base64UrlToBytes(record.signature);
  } catch {
    return fail(["action_shape"]);
  }
  if (pinned.length !== 32 || embedded.length !== 32 || signature.length !== 64 || !sameBytes(pinned, embedded)) {
    return fail(["pin_mismatch"]);
  }
  const { signature: _signature, ...unsigned } = record;
  if (!verifyText(canonicalAction(unsigned), bytesToHex(signature), bytesToHex(embedded))) {
    return fail(["signature_mismatch"]);
  }
  return { ok: true, record, errors: [], trust: "pinned" };
}

function outcomeOf(doc: DecisionRecordDoc): "ALLOWED" | "BLOCKED" {
  if (doc.revokeStatus === "revoked" || doc.result === "revoked" || doc.result === "denied" || doc.result === "escalated") {
    return "BLOCKED";
  }
  if (
    doc.result === "recorded" ||
    doc.result === "would_have_sent" ||
    doc.result === "would_have_closed" ||
    doc.result === "executed"
  ) {
    return "ALLOWED";
  }
  throw new Error("decision_unmapped");
}

function policyApplied(doc: DecisionRecordDoc): string[] {
  return [`playbook:${doc.playbookId}@${doc.playbookVersion}`, `policy:${doc.policyId}@${doc.policyVersion}`].sort();
}

function intentHash(doc: DecisionRecordDoc, sessionId: string): string {
  if (sessionId === "" || doc.promptHash === null) return "";
  return bareHash(doc.promptHash, "intent_hash_shape");
}

function bareHash(value: string, code: string): string {
  const match = /^sha256:([0-9a-f]{64})$/.exec(value);
  if (!match?.[1]) throw new Error(code);
  return match[1];
}

function mapActionId(recordId: string): string {
  const bytes = hexToBytes(digest(recordId).slice(7, 39));
  const version = bytes[6] ?? 0;
  const variant = bytes[8] ?? 0;
  bytes[6] = (version & 0x0f) | 0x40;
  bytes[8] = (variant & 0x3f) | 0x80;
  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function canonicalAction(fields: Omit<ActionRecord, "signature">): string {
  const ordered: Record<string, string | string[]> = {};
  for (const key of Object.keys(fields).sort()) ordered[key] = fields[key as keyof typeof fields];
  return JSON.stringify(ordered);
}

function sortedStrings(value: unknown): value is string[] {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    if (typeof item !== "string" || item.length < 1 || item.length > 200) return false;
    const previous = value[i - 1];
    if (i > 0 && typeof previous === "string" && item < previous) return false;
  }
  return true;
}

function text(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

function fail(errors: string[]): ActionRead {
  return { ok: false, record: null, errors, trust: "pinned" };
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(hex)) throw new Error("hex_shape");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlToBytes(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("base64url_shape");
  const pad = text.length % 4 === 0 ? "" : "=".repeat(4 - (text.length % 4));
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/") + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}
