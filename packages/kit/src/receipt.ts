import { canonical } from "./canonical.js";
import { digest, publicKeyHex, safeEqual, signText, verifyText } from "./crypto.js";
import { evaluate } from "./gate.js";
import { DEMO_AUDITOR_PUBLIC_KEY } from "./keys.js";
import { actionHash } from "./approve.js";
import { permitDigest, verifyPermit } from "./permit.js";
import { verifyRevocation } from "./revoke.js";
import { parsePolicy } from "./policy.js";
import {
  CASE_REF,
  DIGEST,
  ISO_UTC,
  LABEL,
  LOWER_ID,
  OPAQUE_ID,
  PUBLIC_KEY,
  ROLE,
  SIGNATURE,
  TOOL_NAME,
  VERSION,
  isPlainObject,
} from "./shape.js";
import type {
  ActionCall,
  Approval,
  Basis,
  Effect,
  GateDecision,
  Permit,
  Receipt,
  ReceiptResult,
  Revocation,
} from "./types.js";

const RECEIPT_KEYS = [
  "v",
  "id",
  "synthetic",
  "firmId",
  "firmLabel",
  "agentId",
  "agentRole",
  "agentVersion",
  "permitId",
  "permitExpiresAt",
  "permitHash",
  "action",
  "caseRef",
  "argsHash",
  "actionHash",
  "basis",
  "approverRef",
  "approverLabel",
  "decidedAt",
  "result",
  "executedAt",
  "prevHash",
  "payloadHash",
  "alg",
  "publicKey",
  "signature",
] as const;

const RESULTS = new Set<ReceiptResult>([
  "recorded",
  "would_have_sent",
  "would_have_closed",
  "denied",
  "escalated",
  "revoked",
  "executed",
]);

const BASES = new Set<Basis>(["standing_policy", "approval", "revocation", "policy"]);

export interface IssueReceiptInput {
  id: string;
  policy: unknown;
  action: ActionCall;
  permit: Permit;
  approval?: Approval | null;
  revocations?: Revocation[];
  approverKeys?: Record<string, string>;
  now: string;
  result: ReceiptResult;
  prevHash: string | null;
  synthetic: boolean;
  caseRef: string;
  auditorPrivateKey: Uint8Array;
}

export interface VerificationView {
  tone: "verified" | "unknown_issuer" | "rejected";
  title: string;
  detail: string;
  errors: string[];
  chain: "anchored" | "partial" | "broken" | "single";
  receipts: Receipt[];
  synthetic: boolean;
}

export function issueReceipt(input: IssueReceiptInput): Receipt {
  if (input.result === "revoked" || input.result === "executed") {
    throw new Error("result_mismatch");
  }
  const decision = evaluate({
    now: input.now,
    policy: input.policy,
    permit: input.permit,
    action: input.action,
    approval: input.approval,
    revocations: input.revocations,
    approverKeys: input.approverKeys,
  });
  const policy = parsePolicy(input.policy);
  const effect = policy.tools[input.action.tool]?.effect;
  if (!effect) throw new Error("result_mismatch");
  const basis = basisFor(decision, input.result, effect);
  if (input.caseRef !== input.action.args.caseRef) throw new Error("case_ref");
  return signReceipt({
    basis,
    decision,
    approval: basis === "approval" ? input.approval ?? null : null,
    action: input.action,
    permit: input.permit,
    result: input.result,
    id: input.id,
    executedAt: input.now,
    prevHash: input.prevHash,
    synthetic: input.synthetic,
    caseRef: input.caseRef,
    auditorPrivateKey: input.auditorPrivateKey,
  });
}

export function issueRevocationReceipt(input: {
  id: string;
  revocation: Revocation;
  permit: Permit;
  action: ActionCall;
  prevHash: string | null;
  synthetic: boolean;
  caseRef: string;
  now: string;
  auditorPrivateKey: Uint8Array;
}): Receipt {
  if (!verifyRevocation(input.revocation)) throw new Error("revocation_invalid");
  if (!verifyPermit(input.permit)) throw new Error("permit_signature_invalid");
  if (input.revocation.publicKey !== input.permit.publicKey) throw new Error("revocation_key_mismatch");
  if (input.revocation.firmId !== input.permit.firmId) throw new Error("revocation_key_mismatch");
  const active =
    (input.revocation.targetType === "permit" && input.revocation.targetId === input.permit.id) ||
    (input.revocation.targetType === "agent" && input.revocation.targetId === input.permit.agentId);
  if (!active) throw new Error("revocation_target");
  return signReceipt({
    basis: "revocation",
    decision: {
      outcome: "deny",
      reason: "revoked",
      policyId: "revocation",
      actionHash: actionHash({
        firmId: input.action.firmId,
        agentId: input.action.agentId,
        permitId: input.permit.id,
        tool: "revoke",
        args: { targetType: input.revocation.targetType, targetId: input.revocation.targetId, caseRef: input.caseRef },
      }),
    },
    approval: null,
    action: {
      ...input.action,
      tool: "revoke",
      permitId: input.permit.id,
      args: { targetType: input.revocation.targetType, targetId: input.revocation.targetId, caseRef: input.caseRef },
    },
    permit: input.permit,
    result: "revoked",
    id: input.id,
    executedAt: input.now,
    prevHash: input.prevHash,
    synthetic: input.synthetic,
    caseRef: input.caseRef,
    auditorPrivateKey: input.auditorPrivateKey,
  });
}

export function verifyPayload(input: unknown, options: { now?: string; mode?: "sample" | "production" } = {}): VerificationView {
  if (typeof input === "string") {
    if (input.length > 12000) return rejected(["payload_too_large"], "broken");
    try {
      input = JSON.parse(input) as unknown;
    } catch {
      return rejected(["not_json"], "broken");
    }
  }
  const chain = unwrapChain(input);
  if (!chain) return rejected(["schema_invalid"], "broken");
  const checked: Receipt[] = [];
  for (const item of chain) {
    const one = verifyOne(item);
    if (!one.receipt) return rejected(one.errors, "broken");
    checked.push(one.receipt);
  }
  for (let i = 1; i < checked.length; i += 1) {
    if (checked[i]?.prevHash !== checked[i - 1]?.payloadHash) return rejected(["chain_broken"], "broken");
  }
  const pinned = checked.every((receipt) => receipt.publicKey === DEMO_AUDITOR_PUBLIC_KEY);
  const anchored = checked[0]?.prevHash === null;
  const chainState = checked.length === 1 ? (anchored ? "single" : "partial") : anchored ? "anchored" : "partial";
  const synthetic = checked.every((receipt) => receipt.synthetic);
  if (options.mode === "production" && checked.some((receipt) => receipt.publicKey === DEMO_AUDITOR_PUBLIC_KEY)) {
    return {
      tone: "rejected",
      title: "Fixture key",
      detail: "The fixture key is not a production signer. This page will not call the record Valid.",
      errors: ["sample_key"],
      chain: chainState,
      receipts: [],
      synthetic: true,
    };
  }
  if (options.now) {
    const now = Date.parse(options.now);
    const expired = !Number.isFinite(now) || checked.some((receipt) => {
      const expires = Date.parse(receipt.permitExpiresAt);
      return !Number.isFinite(expires) || now >= expires;
    });
    if (expired) {
      return {
        tone: "rejected",
        title: "Expired",
        detail: "The signature matches. This permit has expired. It is not Valid.",
        errors: ["expired"],
        chain: chainState,
        receipts: checked,
        synthetic,
      };
    }
  }
  if (!pinned) {
    return {
      tone: "unknown_issuer",
      title: "Signature valid",
      detail: "The signer is not the pinned fixture key. Treat the issuer as unknown.",
      errors: [],
      chain: chainState,
      receipts: checked,
      synthetic,
    };
  }
  return {
    tone: "verified",
    title: "Verified",
    detail: synthetic
      ? "Signature matches. The signer is the pinned fixture key. This is not a live firm."
      : "Signature matches the public fixture key. A fixture key cannot make this a live firm record.",
    errors: [],
    chain: chainState,
    receipts: checked,
    synthetic: true,
  };
}

export function tamperReceipt(receipt: Receipt): unknown {
  return { ...receipt, result: receipt.result === "would_have_sent" ? "executed" : "would_have_sent" };
}

function signReceipt(input: {
  basis: Basis;
  decision: GateDecision;
  approval: Approval | null;
  action: ActionCall;
  permit: Permit;
  result: ReceiptResult;
  id: string;
  executedAt: string;
  prevHash: string | null;
  synthetic: boolean;
  caseRef: string;
  auditorPrivateKey: Uint8Array;
}): Receipt {
  if (!OPAQUE_ID.test(input.id)) throw new Error("receipt_id");
  if (!CASE_REF.test(input.caseRef)) throw new Error("case_ref");
  if (input.prevHash !== null && !DIGEST.test(input.prevHash)) throw new Error("prev_hash");
  if (!ISO_UTC.test(input.executedAt)) throw new Error("clock_invalid");
  const publicKey = publicKeyHex(input.auditorPrivateKey);
  if (publicKey === DEMO_AUDITOR_PUBLIC_KEY && input.synthetic !== true) {
    throw new Error("demo_key_requires_synthetic_flag");
  }
  const approverRef = input.basis === "approval" ? input.approval?.approverId ?? null : null;
  const approverLabel = input.basis === "approval" ? input.approval?.approverLabel ?? null : null;
  const decidedAt = input.basis === "approval" ? input.approval?.decidedAt ?? null : null;
  if (input.basis === "approval" && (!approverRef || !approverLabel || !decidedAt)) throw new Error("approver_missing");

  const body = {
    v: 1 as const,
    id: input.id,
    synthetic: input.synthetic,
    firmId: input.action.firmId,
    firmLabel: input.action.firmLabel,
    agentId: input.action.agentId,
    agentRole: input.action.agentRole,
    agentVersion: input.action.agentVersion,
    permitId: input.permit.id,
    permitExpiresAt: input.permit.expiresAt,
    permitHash: permitDigest(input.permit),
    action: input.action.tool,
    caseRef: input.caseRef,
    argsHash: digest(canonical(input.action.args)),
    actionHash: input.decision.actionHash,
    basis: input.basis,
    approverRef,
    approverLabel,
    decidedAt,
    result: input.result,
    executedAt: input.executedAt,
    prevHash: input.prevHash,
    alg: "ed25519" as const,
    publicKey,
  };
  const payload = canonical(body);
  const receipt: Receipt = {
    ...body,
    payloadHash: digest(payload),
    signature: signText(payload, input.auditorPrivateKey),
  };
  const view = verifyPayload(receipt);
  if (view.tone === "rejected") throw new Error(view.errors.join(",") || "schema_invalid");
  return receipt;
}

function basisFor(decision: GateDecision, result: ReceiptResult, effect: Effect): Basis {
  if (decision.outcome === "deny") {
    if (result !== "denied") throw new Error("result_mismatch");
    return "policy";
  }
  if (decision.outcome === "escalate") {
    if (result !== "escalated") throw new Error("result_mismatch");
    return "policy";
  }
  if (decision.reason === "standing_policy") {
    if (result !== "recorded") throw new Error("result_mismatch");
    if (effect !== "read" && effect !== "draft") throw new Error("result_mismatch");
    return "standing_policy";
  }
  if (decision.reason !== "approved") throw new Error("result_mismatch");
  if (effect === "send" && result === "would_have_sent") return "approval";
  if (effect === "close" && result === "would_have_closed") return "approval";
  throw new Error("result_mismatch");
}

function verifyOne(value: unknown): { receipt: Receipt | null; errors: string[] } {
  if (!isPlainObject(value)) return { receipt: null, errors: ["schema_invalid"] };
  if (Object.keys(value).length !== RECEIPT_KEYS.length) return { receipt: null, errors: ["schema_invalid"] };
  for (const key of RECEIPT_KEYS) {
    if (!Object.hasOwn(value, key)) return { receipt: null, errors: ["schema_invalid"] };
  }
  if (!shapeOk(value)) return { receipt: null, errors: ["schema_invalid"] };
  const receipt = value as unknown as Receipt;
  const { signature, payloadHash, ...body } = receipt;
  let payload = "";
  try {
    payload = canonical(body);
  } catch {
    return { receipt: null, errors: ["schema_invalid"] };
  }
  if (!safeEqual(digest(payload), payloadHash)) return { receipt: null, errors: ["payload_hash_mismatch"] };
  if (!verifyText(payload, signature, receipt.publicKey)) return { receipt: null, errors: ["signature_mismatch"] };
  return { receipt, errors: [] };
}

function shapeOk(value: Record<string, unknown>): boolean {
  if (value.v !== 1 || value.alg !== "ed25519") return false;
  if (typeof value.synthetic !== "boolean") return false;
  if (typeof value.id !== "string" || !OPAQUE_ID.test(value.id)) return false;
  if (typeof value.firmId !== "string" || !LOWER_ID.test(value.firmId)) return false;
  if (typeof value.firmLabel !== "string" || !LABEL.test(value.firmLabel)) return false;
  if (typeof value.agentId !== "string" || !LOWER_ID.test(value.agentId)) return false;
  if (typeof value.agentRole !== "string" || !ROLE.test(value.agentRole)) return false;
  if (typeof value.agentVersion !== "string" || !VERSION.test(value.agentVersion)) return false;
  if (typeof value.permitId !== "string" || !OPAQUE_ID.test(value.permitId)) return false;
  if (typeof value.permitExpiresAt !== "string" || !ISO_UTC.test(value.permitExpiresAt)) return false;
  if (typeof value.permitHash !== "string" || !DIGEST.test(value.permitHash)) return false;
  if (typeof value.action !== "string" || !TOOL_NAME.test(value.action)) return false;
  if (typeof value.caseRef !== "string" || !CASE_REF.test(value.caseRef)) return false;
  if (typeof value.argsHash !== "string" || !DIGEST.test(value.argsHash)) return false;
  if (typeof value.actionHash !== "string" || !DIGEST.test(value.actionHash)) return false;
  if (typeof value.basis !== "string" || !BASES.has(value.basis as Basis)) return false;
  if (typeof value.result !== "string" || !RESULTS.has(value.result as ReceiptResult)) return false;
  if (typeof value.executedAt !== "string" || !ISO_UTC.test(value.executedAt)) return false;
  if (value.prevHash !== null && (typeof value.prevHash !== "string" || !DIGEST.test(value.prevHash))) return false;
  if (typeof value.payloadHash !== "string" || !DIGEST.test(value.payloadHash)) return false;
  if (typeof value.publicKey !== "string" || !PUBLIC_KEY.test(value.publicKey)) return false;
  if (typeof value.signature !== "string" || !SIGNATURE.test(value.signature)) return false;
  if (value.basis === "approval") {
    if (typeof value.approverRef !== "string" || !LOWER_ID.test(value.approverRef)) return false;
    if (typeof value.approverLabel !== "string" || !LABEL.test(value.approverLabel)) return false;
    if (typeof value.decidedAt !== "string" || !ISO_UTC.test(value.decidedAt)) return false;
  } else if (value.approverRef !== null || value.approverLabel !== null || value.decidedAt !== null) {
    return false;
  }
  return true;
}

function unwrapChain(input: unknown): unknown[] | null {
  if (Array.isArray(input)) return input.length > 0 && input.length <= 20 ? input : null;
  if (!isPlainObject(input)) return null;
  if (Object.hasOwn(input, "chain")) {
    const chain = input.chain;
    if (!Array.isArray(chain) || chain.length === 0 || chain.length > 20) return null;
    return chain;
  }
  if (Object.hasOwn(input, "signature")) return [input];
  return null;
}

function rejected(errors: string[], chain: VerificationView["chain"]): VerificationView {
  return {
    tone: "rejected",
    title: "Not verified",
    detail: "Do not rely on this payload. Authorization facts are withheld when the check fails.",
    errors,
    chain,
    receipts: [],
    synthetic: false,
  };
}
