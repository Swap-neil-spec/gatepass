import { loadPlaybook, verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import {
  amountFromArgs,
  destinationsFromArgs,
  sealAuthority,
  type AuthorityLineage,
  type AuthorityRepresentation,
} from "./lineage.js";

const HEX64 = /^[0-9a-f]{64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const PROFILE = "draft-munoz-scitt-permit-profile-01";

export interface PermitShape {
  id: string;
  decision: "allow" | "deny" | "challenge";
  reason: string;
  subject_type: "gatepass.agent" | "gatepass.playbook";
  subject_id: string;
  action_name: string | null;
  policy_id: string;
  policy_version: string;
  created_at: string;
  binding_request_hash: string | null;
  decision_details: {
    profile: typeof PROFILE;
    experimental: true;
    cose: false;
    scitt: false;
    gatepass_kind: "gatepass.decision" | "gatepass.playbook_mandate";
    gatepass_id: string;
    playbook_id: string;
    playbook_version: string;
    revoke_status: "active" | "revoked";
    result?: DecisionRecordDoc["result"];
    payload_hash?: string;
    gatepass_authority_lineage: AuthorityLineage;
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

export interface DecisionToPermitOptions {
  parent?: PermitShape;
  args?: Record<string, unknown>;
}

export function decisionToPermit(record: unknown, options: DecisionToPermitOptions = {}): PermitShape {
  const check = verifyDecisionRecord(record, options.args ? { args: options.args } : {});
  if (!check.ok || !check.record) throw new Error("decision_not_verifiable");
  const doc = check.record;
  const decision = keelDecision(doc);
  const binding = bareArgsHash(doc.argsHash);
  const lineage = sealAuthority(
    {
      playbook_id: doc.playbookId,
      playbook_version: doc.playbookVersion,
      tools: [doc.tool],
      max_amount: amountFromArgs(options.args),
      destinations: destinationsFromArgs(options.args),
      use: "once",
      binding_request_hash: binding,
    },
    options.parent ? parentLink(options.parent) : null,
  );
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
    binding_request_hash: binding,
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
      gatepass_authority_lineage: lineage,
    },
  };
}

export function mandatePermit(input: {
  playbook: unknown;
  policyVersion: string;
  now: string;
  maxAmount: number | null;
  destinations: string[];
  revoked?: boolean;
}): PermitShape {
  const playbook = loadPlaybook(input.playbook);
  if (!DAY.test(input.policyVersion) || !ISO_UTC.test(input.now)) throw new Error("mandate_invalid");
  const revoked = input.revoked === true;
  const id = `pm_${playbook.id}`;
  const lineage = sealAuthority(
    {
      playbook_id: playbook.id,
      playbook_version: playbook.version,
      tools: playbook.tools.map((tool) => tool.name),
      max_amount: input.maxAmount,
      destinations: input.destinations,
      use: "mandate",
      binding_request_hash: null,
    },
    null,
  );
  return {
    id,
    decision: revoked ? "deny" : "allow",
    reason: revoked ? "gatepass-revoked" : "gatepass-playbook-mandate",
    subject_type: "gatepass.playbook",
    subject_id: playbook.id,
    action_name: null,
    policy_id: playbook.policyId,
    policy_version: input.policyVersion,
    created_at: input.now,
    binding_request_hash: null,
    decision_details: {
      profile: PROFILE,
      experimental: true,
      cose: false,
      scitt: false,
      gatepass_kind: "gatepass.playbook_mandate",
      gatepass_id: id,
      playbook_id: playbook.id,
      playbook_version: playbook.version,
      revoke_status: revoked ? "revoked" : "active",
      gatepass_authority_lineage: lineage,
    },
  };
}

export function withAuthority(permit: PermitShape, patch: Partial<AuthorityRepresentation>): PermitShape {
  const current = permit.decision_details.gatepass_authority_lineage;
  const next = sealAuthority(
    { ...current.authority_representation, ...patch },
    current.parent_permit_id && current.parent_authority_hash
      ? { id: current.parent_permit_id, authorityHash: current.parent_authority_hash }
      : null,
  );
  return {
    ...permit,
    binding_request_hash: next.authority_representation.binding_request_hash,
    decision_details: { ...permit.decision_details, gatepass_authority_lineage: next },
  };
}

export function bindChild(child: PermitShape, parent: PermitShape): PermitShape {
  const link = parentLink(parent);
  const current = child.decision_details.gatepass_authority_lineage;
  return {
    ...child,
    decision_details: {
      ...child.decision_details,
      gatepass_authority_lineage: {
        ...current,
        parent_permit_id: link.id,
        parent_authority_hash: link.authorityHash,
      },
    },
  };
}

function parentLink(parent: PermitShape): { id: string; authorityHash: string } {
  const lineage = parent?.decision_details?.gatepass_authority_lineage;
  if (!lineage?.authority_representation || typeof parent?.id !== "string") throw new Error("parent_authority");
  const again = sealAuthority(lineage.authority_representation, null);
  if (again.authority_hash !== lineage.authority_hash) throw new Error("parent_authority");
  return { id: parent.id, authorityHash: lineage.authority_hash };
}

export function closureForPermit(permit: PermitShape): ClosureShape {
  if (permit.decision !== "allow" || permit.binding_request_hash === null || !HEX64.test(permit.binding_request_hash)) {
    throw new Error("closure_not_applicable");
  }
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
