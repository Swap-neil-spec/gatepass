import { sha256 } from "@noble/hashes/sha256";
import { canonical } from "./canonical.js";
import { utf8 } from "./crypto.js";
import { verifyDecisionRecord, type DecisionCheck, type DecisionRecordDoc } from "./decision-record.js";
import { isPlainObject } from "./shape.js";

export interface HapsClaims {
  issuer: string;
  intent_hash: string;
  presentation_hash: string;
  aud: string;
  jti: string;
  iat: number;
  exp: number;
  assurance: {
    level: "HAPS-PoHP-1";
    verifiedAt: string;
    method: string;
  };
  providerCertification: { ref: string };
}

export interface HapsFixture {
  haps: "0.4";
  experimental: true;
  format: "vc+json";
  credential: string;
  claims: HapsClaims;
  decisionRecord: DecisionRecordDoc;
}

const EXPERIMENTAL_REF = "urn:gatepass:experimental";

export function hapsDigest(text: string): string {
  return `sha256:${Buffer.from(sha256(utf8(text))).toString("base64url")}`;
}

export function writeHapsFixture(record: DecisionRecordDoc, args: Record<string, unknown>, at = record.at): HapsFixture {
  const check = verifyDecisionRecord(record);
  if (!check.ok || !check.record) throw new Error("decision_record_invalid");
  const intent = hapsDigest(canonical(args));
  const view = hapsDigest(canonical({ title: record.tool, summary: record.caseRef, playbookId: record.playbookId }));
  const issued = Math.floor(Date.parse(at) / 1000);
  return {
    haps: "0.4",
    experimental: true,
    format: "vc+json",
    credential: Buffer.from(canonical(record), "utf8").toString("base64url"),
    claims: {
      issuer: "did:web:gatepass.demo",
      intent_hash: intent,
      presentation_hash: view,
      aud: `did:web:${record.firmId}`,
      jti: record.id.length >= 8 ? record.id : `urn:gatepass:${record.id}`,
      iat: issued,
      exp: issued + 120,
      assurance: {
        level: "HAPS-PoHP-1",
        verifiedAt: at,
        method: methodFor(record.presence),
      },
      providerCertification: { ref: EXPERIMENTAL_REF },
    },
    decisionRecord: record,
  };
}

export function readHapsFixture(
  value: unknown,
  options: { args?: Record<string, unknown> } = {},
): { ok: boolean; experimental: true; gatepass: boolean; verdict: "valid" | "tampered" | "revoked" | "rejected" | "haps_only"; errors: string[]; record: DecisionRecordDoc | null } {
  const claims = claimsOf(value);
  const embedded = embeddedRecord(value);
  if (!claims) {
    return { ok: false, experimental: true, gatepass: false, verdict: "tampered", errors: ["haps_shape"], record: null };
  }
  if (!embedded) {
    return {
      ok: true,
      experimental: true,
      gatepass: false,
      verdict: "haps_only",
      errors: [],
      record: null,
    };
  }
  const check: DecisionCheck = verifyDecisionRecord(embedded, { requireActive: false });
  if (check.errors.includes("same_party")) {
    return { ok: false, experimental: true, gatepass: true, verdict: "rejected", errors: check.errors, record: check.record };
  }
  if (!check.record || !check.ok) {
    return { ok: false, experimental: true, gatepass: true, verdict: "tampered", errors: check.errors, record: check.record };
  }
  if (options.args) {
    const intent = hapsDigest(canonical(options.args));
    if (intent !== claims.intent_hash) {
      return { ok: false, experimental: true, gatepass: true, verdict: "tampered", errors: ["args_mismatch"], record: check.record };
    }
  }
  if (check.record.revokeStatus === "revoked" || check.record.result === "revoked") {
    return { ok: true, experimental: true, gatepass: true, verdict: "revoked", errors: [], record: check.record };
  }
  return { ok: true, experimental: true, gatepass: true, verdict: "valid", errors: [], record: check.record };
}

function methodFor(presence: DecisionRecordDoc["presence"]): string {
  if (presence === "webauthn_local") return "webauthn.local";
  if (presence === "ed25519_local") return "ed25519.local";
  if (presence === "passkey_stub") return "passkey.stub";
  if (presence === "software") return "software.approver";
  return "policy.standing";
}

function claimsOf(value: unknown): HapsClaims | null {
  if (!isPlainObject(value)) return null;
  const claims = isPlainObject(value.claims) ? value.claims : value;
  if (!isPlainObject(claims)) return null;
  if (typeof claims.intent_hash !== "string" || !claims.intent_hash.startsWith("sha256:")) return null;
  if (typeof claims.presentation_hash !== "string") return null;
  if (typeof claims.aud !== "string" || typeof claims.jti !== "string") return null;
  if (!isPlainObject(claims.assurance) || typeof claims.assurance.method !== "string") return null;
  return claims as unknown as HapsClaims;
}

function embeddedRecord(value: unknown): unknown {
  if (!isPlainObject(value)) return null;
  return value.decisionRecord ?? null;
}
