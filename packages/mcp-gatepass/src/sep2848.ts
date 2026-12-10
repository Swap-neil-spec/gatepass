/**
 * Experimental records for draft SEP-2848.
 * Head e21df253e8d197076c1240ee6524a43d8e0e4a7b on
 * https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2848
 * read on 3 December 2026. The pull request was still a draft.
 * Actionable Denials, the continuation of SEP-2643, is ext-auth pull 43 at
 * bceccc59b8ec8f543f6b15965dccedddb2d188d7. This file is not an MCP standard.
 */
import {
  canonical,
  digest,
  DEMO_AUDITOR_PUBLIC_KEY,
  demoPrivateKey,
  publicKeyHex,
  signText,
  verifyText,
  type Gateway,
} from "@gatepass/kit";

export const SEP2848_COMMIT = "e21df253e8d197076c1240ee6524a43d8e0e4a7b";
export const ACTIONABLE_DENIALS_COMMIT = "bceccc59b8ec8f543f6b15965dccedddb2d188d7";
export const ELICITATION_REVISION = "2026-07-28";
export const TOOL_APPROVAL_EXTENSION = "io.modelcontextprotocol/tool-approval";
export const ACTIONABLE_DENIALS_EXTENSION = "io.modelcontextprotocol/actionable-denials";
export const DISPOSITION_KEY = "io.modelcontextprotocol/tool-approval-disposition";
export const JOINED_KEY = "io.modelcontextprotocol/tool-approval-joined";

export const DISPOSITIONS = [
  "approved-executed",
  "approved-not-executed",
  "denied-not-executed",
  "execution-error",
  "outcome-unknown",
] as const;

export type Disposition = (typeof DISPOSITIONS)[number];
export type EffectNote = "shadow" | "did-not-occur" | "unknown";

export interface OutcomeEntry {
  v: 1;
  kind: "gatepass.outcome";
  id: string;
  taskId: string | null;
  contextId: string;
  tool: string;
  argsHash: string;
  disposition: Disposition;
  decisionRecordId: string | null;
  invoked: boolean;
  effect: EffectNote;
  at: string;
  synthetic: true;
  alg: "ed25519";
  publicKey: string;
  payloadHash: string;
  signature: string;
}

const stores = new WeakMap<Gateway, OutcomeEntry[]>();

function listFor(gateway: Gateway): OutcomeEntry[] {
  let list = stores.get(gateway);
  if (!list) {
    list = [];
    stores.set(gateway, list);
  }
  return list;
}

export function isDisposition(value: unknown): value is Disposition {
  return typeof value === "string" && (DISPOSITIONS as readonly string[]).includes(value);
}

export function effectFor(disposition: Disposition): EffectNote {
  if (disposition === "approved-executed") return "shadow";
  if (disposition === "denied-not-executed" || disposition === "approved-not-executed") return "did-not-occur";
  return "unknown";
}

export function dispositionText(disposition: Disposition): string {
  if (disposition === "approved-executed") {
    return "Disposition approved-executed. The tool callback ran once. This stub stored a shadow result and did not contact a counterparty.";
  }
  if (disposition === "approved-not-executed") {
    return "Disposition approved-not-executed. Execution was authorized. The invocation never started. No side effect occurred.";
  }
  if (disposition === "denied-not-executed") {
    return "The access request was not approved. Disposition denied-not-executed. The tool was not invoked. The effect did not occur.";
  }
  if (disposition === "execution-error") {
    return "Disposition execution-error. The tool was invoked. The callback failed. A side effect may have occurred. Do not repeat this call automatically.";
  }
  return "Disposition outcome-unknown. The tool may already have run. Its effects may still occur after this result. Do not repeat this call automatically.";
}

export function recordOutcome(
  gateway: Gateway,
  input: {
    id: string;
    taskId: string | null;
    contextId: string;
    tool: string;
    argsHash: string;
    disposition: Disposition;
    decisionRecordId: string | null;
    invoked: boolean;
    at: string;
  },
): OutcomeEntry {
  const publicKey = publicKeyHex(demoPrivateKey("auditor"));
  const body = {
    v: 1 as const,
    kind: "gatepass.outcome" as const,
    id: input.id,
    taskId: input.taskId,
    contextId: input.contextId,
    tool: input.tool,
    argsHash: input.argsHash,
    disposition: input.disposition,
    decisionRecordId: input.decisionRecordId,
    invoked: input.invoked,
    effect: effectFor(input.disposition),
    at: input.at,
    synthetic: true as const,
    alg: "ed25519" as const,
    publicKey,
  };
  const payload = canonical(body);
  const entry: OutcomeEntry = {
    ...body,
    payloadHash: digest(payload),
    signature: signText(payload, demoPrivateKey("auditor")),
  };
  listFor(gateway).push(entry);
  return entry;
}

export function outcomeEntries(gateway: Gateway): OutcomeEntry[] {
  return listFor(gateway).map((entry) => ({ ...entry }));
}

export function verifyOutcomeEntry(value: unknown): { ok: boolean; errors: string[]; entry: OutcomeEntry | null } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, errors: ["schema_invalid"], entry: null };
  }
  const row = value as Record<string, unknown>;
  const errors: string[] = [];
  if (row.v !== 1 || row.kind !== "gatepass.outcome" || row.alg !== "ed25519" || row.synthetic !== true) {
    errors.push("schema_invalid");
  }
  if (!isDisposition(row.disposition)) errors.push("disposition_invalid");
  if (typeof row.signature !== "string" || typeof row.payloadHash !== "string" || typeof row.publicKey !== "string") {
    errors.push("schema_invalid");
  }
  if (row.publicKey !== DEMO_AUDITOR_PUBLIC_KEY) errors.push("public_key_unexpected");
  if (errors.length > 0) return { ok: false, errors, entry: null };
  const { signature, payloadHash, ...body } = row;
  let payload = "";
  try {
    payload = canonical(body);
  } catch {
    return { ok: false, errors: ["schema_invalid"], entry: null };
  }
  if (digest(payload) !== payloadHash) errors.push("payload_hash_mismatch");
  if (!verifyText(payload, signature as string, row.publicKey as string)) errors.push("signature_mismatch");
  if (isDisposition(row.disposition) && row.effect !== effectFor(row.disposition)) errors.push("effect_mismatch");
  if (errors.length > 0) return { ok: false, errors, entry: null };
  return { ok: true, errors: [], entry: row as unknown as OutcomeEntry };
}
