import { createHash } from "node:crypto";
import { verifyDecisionRecord, type DecisionCheck, type DecisionRecordDoc } from "@gatepass/kit";
import { checkReceipt, evaluateIdBinding } from "./check.js";
import { HASH_RE, UUID_RE, canonicalJson, decodeCanonicalBase64, isObject, sha256Hex } from "./json.js";

export const INPUT_LAYOUT =
  "gatepass-aer1-input/1: Section 7.1 canonical JSON of the inputs member. Member names are sorted by Unicode code point, there is no whitespace outside strings, and non-ASCII is escaped as lowercase \\uXXXX. inputs is the GatePass action argument object when this receipt was exported here.";

export interface Aer1Receipt {
  id: string;
  receipt_schema_version: "0.4";
  created_at: string;
  tool: { name: string; version: string; scope: string };
  provenance_class: "OBSERVED VIA GATEWAY";
  canonical_bytes: string;
  output_hash: string;
  metadata_hash: string;
  input_hash: string;
  input_layout: string;
  verification_status: "verified";
  execution_context: {
    source: "stripe.treasury.fixture" | "gatepass";
    framework: { name: "gatepass"; version: "0.1.0" };
    model: null | { name: string; version: string };
    payment: null;
  };
}

export interface Aer1Read {
  ok: boolean;
  structural: "pass" | "verification failed" | "rejected";
  reason: string;
  idVerdict: string;
  legacy: boolean;
  anchorOutcome: string;
  decision: DecisionCheck | null;
  errors: string[];
}

export function decisionToAer1(record: unknown, options: { source?: "stripe.treasury.fixture" | "gatepass"; inputs?: unknown } = {}): Aer1Receipt {
  const check = verifyDecisionRecord(record);
  if (!check.ok || !check.record) throw new Error("decision_not_verifiable");
  const doc = check.record;
  const inputs = options.inputs ?? { caseRef: doc.caseRef, tool: doc.tool, argsHash: doc.argsHash };
  const observed = {
    decision: doc,
    execution: "not_executed",
    gate: doc.result,
    inputs,
    issuer_claims: { provenance_class: "OBSERVED VIA GATEWAY" },
    kind: "gatepass.decision",
    receipt_schema_version: "0.4",
    revoke_status: doc.revokeStatus,
    sent_to_stripe: false,
    tool: doc.tool,
  };
  const bytes = Buffer.from(canonicalJson(observed), "utf8");
  const outputHash = `sha256:${sha256Hex(bytes)}`;
  const tool = { name: doc.tool, scope: doc.namespaceId, version: "0.1.0" };
  const metadata = {
    created_at: doc.at,
    id: receiptUuid(doc.id),
    output_hash: outputHash,
    provenance_class: "OBSERVED VIA GATEWAY" as const,
    receipt_schema_version: "0.4" as const,
    tool,
  };
  const receipt: Aer1Receipt = {
    id: metadata.id,
    receipt_schema_version: "0.4",
    created_at: doc.at,
    tool,
    provenance_class: "OBSERVED VIA GATEWAY",
    canonical_bytes: bytes.toString("base64"),
    output_hash: outputHash,
    metadata_hash: `sha256:${sha256Hex(canonicalJson(metadata))}`,
    input_hash: `sha256:${sha256Hex(canonicalJson(inputs))}`,
    input_layout: INPUT_LAYOUT,
    verification_status: "verified",
    execution_context: {
      source: options.source ?? "gatepass",
      framework: { name: "gatepass", version: "0.1.0" },
      model: doc.modelVersion ? { name: doc.modelVersion, version: "unspecified" } : null,
      payment: null,
    },
  };
  const read = readAer1(receipt, { raw: canonicalJson(receipt), expectedId: receipt.id });
  if (!read.ok || !read.decision?.ok) throw new Error(read.reason || read.decision?.errors.join(",") || "aer1_invalid");
  return receipt;
}

export function readAer1(
  value: unknown,
  options: { raw?: string; expectedId?: string; resolved?: unknown; requireActive?: boolean } = {},
): Aer1Read {
  if (!isAer1Receipt(value)) {
    return {
      ok: false,
      structural: "rejected",
      reason: "not an AER-1 receipt",
      idVerdict: "absent",
      legacy: false,
      anchorOutcome: "absent",
      decision: null,
      errors: ["aer1_shape"],
    };
  }
  const binding = evaluateIdBinding(value, options.expectedId, options.resolved);
  const checked = checkReceipt(value, options.raw);
  const structural = checked.failures.length === 0 ? "pass" : failureClass(checked.failures);
  const decision = embeddedDecision(value, options.requireActive === true);
  const errors = [...checked.failures];
  if (decision && !decision.ok) errors.push(...decision.errors);
  if (options.requireActive && decision?.record?.revokeStatus === "revoked") errors.push("revoked");
  const ok = structural === "pass" && (decision === null || (decision.ok && !(options.requireActive && decision.record?.revokeStatus === "revoked")));
  return {
    ok,
    structural,
    reason: errors[0] ?? (checked.legacy ? "legacy acceptance" : "commitment matches"),
    idVerdict: binding.idVerdict,
    legacy: checked.legacy,
    anchorOutcome: "absent",
    decision,
    errors,
  };
}

export function isAer1Receipt(value: unknown): value is Record<string, unknown> {
  return (
    isObject(value) &&
    typeof value.receipt_schema_version === "string" &&
    typeof value.canonical_bytes === "string" &&
    typeof value.output_hash === "string" &&
    HASH_RE.test(value.output_hash)
  );
}

function embeddedDecision(receipt: Record<string, unknown>, requireActive: boolean): DecisionCheck | null {
  const decoded = decodeCanonicalBase64(String(receipt.canonical_bytes));
  if (!decoded.raw) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(decoded.raw.toString("utf8")) as unknown;
  } catch {
    return null;
  }
  if (!isObject(payload) || !isObject(payload.decision) || payload.decision.kind !== "gatepass.decision") return null;
  return verifyDecisionRecord(payload.decision, { requireActive });
}

function failureClass(failures: string[]): "verification failed" | "rejected" {
  const hash = failures.some((failure) => failure.includes("does not match") || failure.includes("mismatch"));
  return hash ? "verification failed" : "rejected";
}

function receiptUuid(decisionId: string): string {
  const hash = createHash("sha256").update(`gatepass.aer1/1:${decisionId}`).digest().subarray(0, 16);
  const bytes = Buffer.from(hash);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  if (!UUID_RE.test(id)) throw new Error("aer1_id");
  return id;
}

export type { DecisionRecordDoc };
