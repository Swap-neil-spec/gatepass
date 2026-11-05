import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";

const HEX64 = /^[0-9a-f]{64}$/;
const PROFILE = "draft-munoz-scitt-permit-profile-00";

export interface PermitShape {
  id: string;
  decision: "allow" | "deny" | "challenge";
  reason: string;
  subject_type: "gatepass.agent";
  subject_id: string;
  action_name: string;
  policy_id: string;
  policy_version: string;
  created_at: string;
  binding_request_hash: string;
  decision_details: {
    profile: typeof PROFILE;
    experimental: true;
    cose: false;
    scitt: false;
    gatepass_kind: "gatepass.decision";
    gatepass_id: string;
    playbook_id: string;
    playbook_version: string;
    revoke_status: "active" | "revoked";
    result: DecisionRecordDoc["result"];
    payload_hash: string;
  };
}

export interface PermitView {
  id: string | null;
  decision: "allow" | "deny" | "challenge";
  subjectType: string;
  subjectId: string;
  actionName: string | null;
  policyId: string;
  policyVersion: string;
  bindingRequestHash: string | null;
  createdAt: string | null;
}

export interface ClosureShape {
  binding_version: "closure_v2";
  permit_id: string;
  dispatch_request_digest_v1: string;
  provider_response_digest_v1: null;
  client_response_digest_v1: null;
  dispatch_request_digest_semantics: "copied_from_permit_binding_request_hash";
}

export interface ClosureView {
  permitId: string;
  dispatchRequestDigest: string;
}

export interface PermitMatch {
  bound: boolean;
  experimental: true;
  profile: typeof PROFILE;
  cose: false;
  scitt: false;
  errors: string[];
}

export function decisionToPermit(record: unknown): PermitShape {
  const check = verifyDecisionRecord(record);
  if (!check.ok || !check.record) throw new Error("decision_not_verifiable");
  const doc = check.record;
  const decision = keelDecision(doc);
  return {
    id: doc.id,
    decision,
    reason: reasonFor(doc, decision),
    subject_type: "gatepass.agent",
    subject_id: doc.agentId,
    action_name: doc.tool,
    policy_id: doc.policyId,
    policy_version: doc.policyVersion,
    created_at: doc.at,
    binding_request_hash: bareArgsHash(doc.argsHash),
    decision_details: {
      profile: PROFILE,
      experimental: true,
      cose: false,
      scitt: false,
      gatepass_kind: "gatepass.decision",
      gatepass_id: doc.id,
      playbook_id: doc.playbookId,
      playbook_version: doc.playbookVersion,
      revoke_status: doc.revokeStatus,
      result: doc.result,
      payload_hash: doc.payloadHash,
    },
  };
}

export function closureForPermit(permit: PermitShape): ClosureShape {
  if (permit.decision !== "allow" || !HEX64.test(permit.binding_request_hash)) throw new Error("closure_not_applicable");
  return {
    binding_version: "closure_v2",
    permit_id: permit.id,
    dispatch_request_digest_v1: permit.binding_request_hash,
    provider_response_digest_v1: null,
    client_response_digest_v1: null,
    dispatch_request_digest_semantics: "copied_from_permit_binding_request_hash",
  };
}

export function readPermitShape(value: unknown): { ok: boolean; permit: PermitView | null; errors: string[] } {
  if (!isPlain(value)) return { ok: false, permit: null, errors: ["permit_shape"] };
  const decision = value.decision;
  if (decision !== "allow" && decision !== "deny" && decision !== "challenge") {
    return { ok: false, permit: null, errors: ["permit_decision"] };
  }
  if (!shortText(value.subject_type, 64) || !shortText(value.subject_id, 200)) {
    return { ok: false, permit: null, errors: ["permit_subject"] };
  }
  if (!shortText(value.policy_id, 80) || !shortText(value.policy_version, 40)) {
    return { ok: false, permit: null, errors: ["permit_policy"] };
  }
  let binding: string | null = null;
  if (value.binding_request_hash === null) binding = null;
  else if (typeof value.binding_request_hash === "string" && HEX64.test(value.binding_request_hash)) binding = value.binding_request_hash;
  else return { ok: false, permit: null, errors: ["permit_binding"] };
  const actionName = value.action_name === undefined ? null : value.action_name;
  if (actionName !== null && !shortText(actionName, 80)) return { ok: false, permit: null, errors: ["permit_shape"] };
  const createdAt = value.created_at === undefined ? null : value.created_at;
  if (createdAt !== null && !shortText(createdAt, 40)) return { ok: false, permit: null, errors: ["permit_shape"] };
  const id = value.id === undefined ? null : value.id;
  if (id !== null && !shortText(id, 80)) return { ok: false, permit: null, errors: ["permit_shape"] };
  return {
    ok: true,
    errors: [],
    permit: {
      id,
      decision,
      subjectType: value.subject_type,
      subjectId: value.subject_id,
      actionName,
      policyId: value.policy_id,
      policyVersion: value.policy_version,
      bindingRequestHash: binding,
      createdAt,
    },
  };
}

export function readClosure(value: unknown): { ok: boolean; closure: ClosureView | null; errors: string[] } {
  if (!isPlain(value)) return { ok: false, closure: null, errors: ["closure_shape"] };
  if (value.binding_version !== "closure_v2") return { ok: false, closure: null, errors: ["closure_shape"] };
  if (!shortText(value.permit_id, 80)) return { ok: false, closure: null, errors: ["closure_shape"] };
  if (typeof value.dispatch_request_digest_v1 !== "string" || !HEX64.test(value.dispatch_request_digest_v1)) {
    return { ok: false, closure: null, errors: ["closure_digest"] };
  }
  if (!digestOrNull(value.provider_response_digest_v1) || !digestOrNull(value.client_response_digest_v1)) {
    return { ok: false, closure: null, errors: ["closure_digest"] };
  }
  return {
    ok: true,
    errors: [],
    closure: { permitId: value.permit_id, dispatchRequestDigest: value.dispatch_request_digest_v1 },
  };
}

export function matchPermit(record: unknown, permit: unknown, closure?: unknown): PermitMatch {
  const check = verifyDecisionRecord(record);
  const read = readPermitShape(permit);
  const errors: string[] = [];
  if (!check.ok || !check.record) errors.push(...(check.errors.length > 0 ? check.errors : ["decision_not_verifiable"]));
  if (!read.ok || !read.permit) errors.push(...read.errors);
  if (check.ok && check.record && read.ok && read.permit) {
    const doc = check.record;
    const view = read.permit;
    if (view.decision !== keelDecision(doc)) errors.push("decision_mismatch");
    if (view.subjectId !== doc.agentId) errors.push("subject_mismatch");
    if (view.policyId !== doc.policyId || view.policyVersion !== doc.policyVersion) errors.push("policy_mismatch");
    if (view.bindingRequestHash !== bareArgsHash(doc.argsHash)) errors.push("binding_mismatch");
    if (closure !== undefined) {
      const closed = readClosure(closure);
      if (!closed.ok || !closed.closure) errors.push(...closed.errors);
      else {
        if (view.id !== null && closed.closure.permitId !== view.id) errors.push("closure_permit");
        if (closed.closure.dispatchRequestDigest !== view.bindingRequestHash) errors.push("closure_mismatch");
      }
    }
  }
  return {
    bound: errors.length === 0,
    experimental: true,
    profile: PROFILE,
    cose: false,
    scitt: false,
    errors,
  };
}

function keelDecision(doc: DecisionRecordDoc): "allow" | "deny" | "challenge" {
  if (doc.revokeStatus === "revoked" || doc.result === "revoked" || doc.result === "denied") return "deny";
  if (doc.result === "escalated") return "challenge";
  if (
    doc.result === "recorded" ||
    doc.result === "would_have_sent" ||
    doc.result === "would_have_closed" ||
    doc.result === "executed"
  ) {
    return "allow";
  }
  throw new Error("decision_unmapped");
}

function reasonFor(doc: DecisionRecordDoc, decision: PermitShape["decision"]): string {
  if (decision === "challenge") return "gatepass-escalated";
  if (doc.revokeStatus === "revoked" || doc.result === "revoked") return "gatepass-revoked";
  if (doc.result === "denied") return "gatepass-denied";
  if (decision === "allow") return "gatepass-verified";
  return "gatepass-denied";
}

function bareArgsHash(argsHash: string): string {
  const match = /^sha256:([0-9a-f]{64})$/.exec(argsHash);
  if (!match?.[1]) throw new Error("args_hash_shape");
  return match[1];
}

function digestOrNull(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && HEX64.test(value));
}

function shortText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
