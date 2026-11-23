import { createRequire } from "node:module";
import {
  canonical,
  demoApproverKeys,
  demoPrivateKey,
  digest,
  evaluate,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  issueRevocation,
  loadPlaybook,
  parsePolicy,
  publicKeyHex,
  revokeDecisionRecord,
  signText,
  standingProfile,
  verifyDecisionRecord,
  verifyPermit,
  verifyRevocation,
  verifyText,
  type DecisionCheck,
  type DecisionRecordDoc,
  type Permit,
  type Policy,
  type Revocation,
} from "@gatepass/kit";
const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const LOWER_ID = /^[a-z0-9_-]{3,64}$/;
const OPAQUE_ID = /^[A-Za-z0-9_-]{4,80}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
import { isTreasuryTool, parseRequest, type NormalizedCall, type TreasuryTool } from "./shape.js";

const require = createRequire(import.meta.url);
export const treasuryPolicy: unknown = require("../policy/treasury.json");
export const treasuryPlaybook: unknown = require("../policy/playbook.json");

const FIRM_ID = "firm_demo_bd";
const FIRM_LABEL = "Demo BD (synthetic)";
const AGENT_ID = "payer_01";
const AGENT_ROLE = "payer";
const AGENT_VERSION = "v1.0";
const NAMESPACE_ID = "ns_treasury";
const APPROVER_ID = "ops_j_rivera";
const APPROVER_LABEL = "J. Rivera, Ops";

export interface MandateSpec {
  amountCap: number;
  currency: string;
  destinations: string[];
  tools: TreasuryTool[];
  issuedAt: string;
  expiresAt: string;
  approverId?: string;
}

export interface TreasuryMandate {
  v: 1;
  kind: "gatepass.treasury_mandate";
  id: string;
  playbookId: string;
  playbookVersion: string;
  policyId: string;
  namespaceId: string;
  profileId: string;
  firmId: string;
  firmLabel: string;
  agentId: string;
  agentRole: string;
  agentVersion: string;
  approverId: string;
  approverLabel: string;
  amountCap: number;
  currency: string;
  destinations: string[];
  tools: TreasuryTool[];
  issuedAt: string;
  expiresAt: string;
  alg: "ed25519";
  publicKey: string;
  signature: string;
}

export interface ExactArgPermit {
  v: 1;
  kind: "gatepass.exact_arg_permit";
  id: string;
  mandateId: string;
  permit: Permit;
  tool: TreasuryTool;
  amount: number;
  currency: string;
  destination: string;
  extraDestinations: string[];
  argsHash: string;
  caseRef: string;
  expiresAt: string;
  alg: "ed25519";
  publicKey: string;
  signature: string;
}

export interface TreasuryCall {
  tool: TreasuryTool;
  caseRef: string;
  request: Record<string, unknown>;
}

export interface TreasuryResult {
  status: "recorded" | "denied";
  reason: string;
  sentToStripe: false;
  record: DecisionRecordDoc | null;
  exact: ExactArgPermit | null;
  check: DecisionCheck | null;
}

const MANDATE_KEYS = [
  "v",
  "kind",
  "id",
  "playbookId",
  "playbookVersion",
  "policyId",
  "namespaceId",
  "profileId",
  "firmId",
  "firmLabel",
  "agentId",
  "agentRole",
  "agentVersion",
  "approverId",
  "approverLabel",
  "amountCap",
  "currency",
  "destinations",
  "tools",
  "issuedAt",
  "expiresAt",
  "alg",
  "publicKey",
  "signature",
] as const;

export function issueTreasuryMandate(spec: MandateSpec): TreasuryMandate {
  const policy = parsePolicy(treasuryPolicy);
  const playbook = loadPlaybook(treasuryPlaybook);
  if (spec.amountCap < 1 || !Number.isSafeInteger(spec.amountCap)) throw new Error("amount_shape");
  if (!/^[a-z]{3}$/.test(spec.currency)) throw new Error("currency_shape");
  if (!Array.isArray(spec.destinations) || spec.destinations.length === 0) throw new Error("destination_shape");
  const destinations = spec.destinations.map((item) => {
    if (typeof item !== "string" || !/^[A-Za-z0-9_]{3,80}$/.test(item)) throw new Error("destination_shape");
    return item;
  });
  if (new Set(destinations).size !== destinations.length) throw new Error("destination_shape");
  if (!Array.isArray(spec.tools) || spec.tools.length === 0) throw new Error("unknown_tool");
  const tools = spec.tools.map((tool) => {
    if (!isTreasuryTool(tool) || !policy.tools[tool]) throw new Error("unknown_tool");
    return tool;
  });
  if (!ISO_UTC.test(spec.issuedAt) || !ISO_UTC.test(spec.expiresAt)) throw new Error("mandate_time");
  const issued = Date.parse(spec.issuedAt);
  const expires = Date.parse(spec.expiresAt);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || expires <= issued) throw new Error("mandate_time");
  const approverId = spec.approverId ?? APPROVER_ID;
  if (!LOWER_ID.test(approverId)) throw new Error("mandate_invalid");
  const profile = standingProfile({ id: NAMESPACE_ID, label: "Treasury desk" }, playbook);
  const body = {
    v: 1 as const,
    kind: "gatepass.treasury_mandate" as const,
    id: "md_treasury_fixture",
    playbookId: playbook.id,
    playbookVersion: playbook.version,
    policyId: policy.id,
    namespaceId: profile.namespaceId,
    profileId: profile.id,
    firmId: FIRM_ID,
    firmLabel: FIRM_LABEL,
    agentId: AGENT_ID,
    agentRole: AGENT_ROLE,
    agentVersion: AGENT_VERSION,
    approverId,
    approverLabel: APPROVER_LABEL,
    amountCap: spec.amountCap,
    currency: spec.currency,
    destinations,
    tools,
    issuedAt: spec.issuedAt,
    expiresAt: spec.expiresAt,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(demoPrivateKey("firm")),
  };
  return { ...body, signature: signText(canonical(body), demoPrivateKey("firm")) };
}

export function readMandate(value: unknown): TreasuryMandate {
  if (!isPlainObject(value)) throw new Error("mandate_invalid");
  if (Object.keys(value).length !== MANDATE_KEYS.length) throw new Error("mandate_invalid");
  for (const key of MANDATE_KEYS) {
    if (!Object.hasOwn(value, key)) throw new Error("mandate_invalid");
  }
  const { signature, ...body } = value;
  if (typeof signature !== "string" || !verifyText(canonical(body), signature, String(value.publicKey))) {
    throw new Error("mandate_invalid");
  }
  if (value.kind !== "gatepass.treasury_mandate" || value.v !== 1) throw new Error("mandate_invalid");
  return value as unknown as TreasuryMandate;
}

export function deriveExactPermit(mandate: TreasuryMandate, call: TreasuryCall): ExactArgPermit {
  const parsed = readMandate(mandate);
  const normalized = parseRequest(call.tool, call.request);
  assertInside(parsed, normalized, call);
  return signExact(parsed, normalized, call);
}

export function runTreasuryCall(input: {
  mandate: TreasuryMandate;
  call: TreasuryCall;
  now: string;
  exact?: ExactArgPermit | null;
  revocations?: Revocation[];
  prev?: DecisionRecordDoc | null;
  approverKeys?: Record<string, string>;
}): TreasuryResult {
  const mandate = readMandate(input.mandate);
  if (!ISO_UTC.test(input.now)) return deny(mandate, input, null, "clock_invalid");
  let normalized: NormalizedCall;
  try {
    normalized = parseRequest(input.call.tool, input.call.request);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "request_shape";
    return deny(mandate, input, null, reason);
  }
  const inside = insideReason(mandate, normalized, input.call, input.now);
  if (inside) return deny(mandate, input, normalized, inside);
  const exact = input.exact ? readExact(input.exact) : signExact(mandate, normalized, input.call);
  const drift = driftReason(exact, normalized, input.call);
  if (drift) return deny(mandate, input, normalized, drift, exact);
  const revoked = revocationReason(input.revocations ?? [], exact.permit, input.now);
  if (revoked) return deny(mandate, input, normalized, revoked, exact);
  return allow(mandate, input, normalized, exact);
}

export function revokeTreasuryCall(input: {
  mandate: TreasuryMandate;
  exact: ExactArgPermit;
  prior: DecisionRecordDoc;
  at: string;
}): { revocation: Revocation; record: DecisionRecordDoc; check: DecisionCheck } {
  const exact = readExact(input.exact);
  readMandate(input.mandate);
  if (!ISO_UTC.test(input.at)) throw new Error("clock_invalid");
  const revocation = issueRevocation({
    id: `rv_${exact.id.slice(3)}`,
    targetType: "permit",
    targetId: exact.permit.id,
    firmId: exact.permit.firmId,
    reason: "operator_revoke",
    revokedAt: input.at,
    privateKey: demoPrivateKey("firm"),
  });
  const record = revokeDecisionRecord({
    id: `dr_rv_${exact.id.slice(3)}`,
    prior: input.prior,
    at: input.at,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return { revocation, record, check: verifyDecisionRecord(record, { requireActive: true }) };
}

export function sampleMandate(): TreasuryMandate {
  return issueTreasuryMandate({
    amountCap: 5000,
    currency: "usd",
    destinations: ["pm_treasury_vendor", "ba_treasury_own", "acct_vendor_recipient", "usba_vendor_method", "eur"],
    tools: ["outbound_transfer", "payout", "outbound_payment", "currency_conversion"],
    issuedAt: "2026-11-23T14:00:00.000Z",
    expiresAt: "2026-11-24T14:00:00.000Z",
  });
}

function allow(
  mandate: TreasuryMandate,
  input: {
    call: TreasuryCall;
    now: string;
    prev?: DecisionRecordDoc | null;
    revocations?: Revocation[];
    approverKeys?: Record<string, string>;
  },
  normalized: NormalizedCall,
  exact: ExactArgPermit,
): TreasuryResult {
  const policy = parsePolicy(treasuryPolicy);
  const action = actionFor(exact.permit, input.call);
  const approverKeys = input.approverKeys ?? demoApproverKeys();
  const approval = issueApproval({
    id: `ap_${exact.id.slice(3)}`,
    action,
    permit: exact.permit,
    approverId: mandate.approverId,
    approverLabel: mandate.approverLabel,
    decision: "approve",
    decidedAt: shift(input.now, -10_000),
    approvalWindowSeconds: policy.approvalWindowSeconds,
    privateKey: demoPrivateKey("approver"),
  });
  const gate = evaluate({
    now: input.now,
    policy,
    permit: exact.permit,
    action,
    approval,
    revocations: input.revocations,
    approverKeys,
  });
  if (gate.outcome !== "allow") return deny(mandate, input, normalized, gate.reason, exact);
  const receipt = issueReceipt({
    id: `rc_${exact.id.slice(3)}`,
    policy,
    action,
    permit: exact.permit,
    approval,
    revocations: input.revocations,
    approverKeys,
    now: input.now,
    result: "would_have_sent",
    prevHash: input.prev?.payloadHash ?? null,
    synthetic: true,
    caseRef: input.call.caseRef,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const record = issueDecisionRecord({
    id: `dr_${exact.id.slice(3)}`,
    receipt,
    namespaceId: mandate.namespaceId,
    profileId: mandate.profileId,
    playbookId: mandate.playbookId,
    playbookVersion: mandate.playbookVersion,
    policyId: mandate.policyId,
    policyVersion: policy.version,
    prevHash: input.prev?.payloadHash ?? null,
    presence: "software",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const check = verifyDecisionRecord(record, { args: action.args, requireActive: true });
  return { status: "recorded", reason: "exact_args", sentToStripe: false, record, exact, check };
}

function deny(
  mandate: TreasuryMandate,
  input: { call: TreasuryCall; now: string; prev?: DecisionRecordDoc | null; revocations?: Revocation[] },
  normalized: NormalizedCall | null,
  reason: string,
  exact?: ExactArgPermit,
): TreasuryResult {
  if (!CASE_REF.test(input.call.caseRef) || !ISO_UTC.test(input.now)) {
    return { status: "denied", reason, sentToStripe: false, record: null, exact: exact ?? null, check: null };
  }
  const policy = parsePolicy(treasuryPolicy);
  let permit = exact?.permit;
  if (!permit && isTreasuryTool(input.call.tool) && policy.tools[input.call.tool]) {
    try {
      permit = issueToolPermit(mandate, input.call.tool, input.call.caseRef);
    } catch {
      permit = undefined;
    }
  }
  if (!permit) {
    return { status: "denied", reason, sentToStripe: false, record: null, exact: exact ?? null, check: null };
  }
  const action = actionFor(permit, input.call);
  let receipt;
  try {
    receipt = issueReceipt({
      id: `rc_no_${stamp(input.call)}`,
      policy,
      action,
      permit,
      approval: null,
      revocations: input.revocations,
      approverKeys: demoApproverKeys(),
      now: input.now,
      result: "denied",
      prevHash: input.prev?.payloadHash ?? null,
      synthetic: true,
      caseRef: input.call.caseRef,
      auditorPrivateKey: demoPrivateKey("auditor"),
    });
  } catch {
    return { status: "denied", reason, sentToStripe: false, record: null, exact: exact ?? null, check: null };
  }
  const record = issueDecisionRecord({
    id: `dr_no_${stamp(input.call)}`,
    receipt,
    namespaceId: mandate.namespaceId,
    profileId: mandate.profileId,
    playbookId: mandate.playbookId,
    playbookVersion: mandate.playbookVersion,
    policyId: mandate.policyId,
    policyVersion: policy.version,
    prevHash: input.prev?.payloadHash ?? null,
    presence: "unspecified",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const check = verifyDecisionRecord(record, { args: action.args });
  return { status: "denied", reason, sentToStripe: false, record, exact: exact ?? null, check };
}

function assertInside(mandate: TreasuryMandate, normalized: NormalizedCall, call: TreasuryCall): void {
  const reason = insideReason(mandate, normalized, call, mandate.issuedAt);
  if (reason && reason !== "mandate_not_yet") throw new Error(reason);
}

function insideReason(mandate: TreasuryMandate, normalized: NormalizedCall, call: TreasuryCall, now: string): string | null {
  if (!CASE_REF.test(call.caseRef)) return "case_ref";
  if (!mandate.tools.includes(normalized.tool)) return "tool_not_permitted";
  const at = Date.parse(now);
  if (at < Date.parse(mandate.issuedAt)) return "mandate_not_yet";
  if (at >= Date.parse(mandate.expiresAt)) return "mandate_expired";
  if (normalized.currency !== mandate.currency) return "currency_drift";
  if (normalized.amount > mandate.amountCap) return "amount_drift";
  if (!mandate.destinations.includes(normalized.destination)) return "destination_drift";
  for (const extra of extraDestinations(normalized)) {
    if (!mandate.destinations.includes(extra)) return "destination_drift";
  }
  return null;
}

function driftReason(exact: ExactArgPermit, normalized: NormalizedCall, call: TreasuryCall): string | null {
  const args = actionArgs(call);
  if (digest(canonical(args)) !== exact.argsHash) {
    if (normalized.amount !== exact.amount) return "amount_drift";
    if (normalized.currency !== exact.currency) return "currency_drift";
    if (normalized.destination !== exact.destination) return "destination_drift";
    const extras = extraDestinations(normalized);
    if (extras.join("\n") !== exact.extraDestinations.join("\n")) return "destination_drift";
    return "args_drift";
  }
  if (normalized.amount !== exact.amount) return "amount_drift";
  if (normalized.currency !== exact.currency) return "currency_drift";
  if (normalized.destination !== exact.destination) return "destination_drift";
  return null;
}

function extraDestinations(normalized: NormalizedCall): string[] {
  if (normalized.tool !== "outbound_payment") return [];
  const to = normalized.request.to;
  if (!isPlainObject(to) || typeof to.payout_method !== "string") return [];
  return [to.payout_method];
}

function signExact(mandate: TreasuryMandate, normalized: NormalizedCall, call: TreasuryCall): ExactArgPermit {
  const policy = parsePolicy(treasuryPolicy);
  const args = actionArgs(call);
  const id = `pm_${stamp(call)}`;
  const permit = issuePermit(
    {
      id,
      firmId: mandate.firmId,
      agentId: mandate.agentId,
      taskClass: "treasury_fixture",
      tools: [normalized.tool],
      issuedAt: mandate.issuedAt,
      expiresAt: mandate.expiresAt,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
  const body = {
    v: 1 as const,
    kind: "gatepass.exact_arg_permit" as const,
    id,
    mandateId: mandate.id,
    permit,
    tool: normalized.tool,
    amount: normalized.amount,
    currency: normalized.currency,
    destination: normalized.destination,
    extraDestinations: extraDestinations(normalized),
    argsHash: digest(canonical(args)),
    caseRef: call.caseRef,
    expiresAt: mandate.expiresAt,
    alg: "ed25519" as const,
    publicKey: publicKeyHex(demoPrivateKey("firm")),
  };
  return { ...body, signature: signText(canonical(body), demoPrivateKey("firm")) };
}

function readExact(value: ExactArgPermit): ExactArgPermit {
  if (!isPlainObject(value) || value.kind !== "gatepass.exact_arg_permit") throw new Error("permit_invalid");
  const { signature, ...body } = value;
  if (typeof signature !== "string" || !verifyText(canonical(body), signature, String(value.publicKey))) {
    throw new Error("permit_invalid");
  }
  if (!verifyPermit(value.permit)) throw new Error("permit_invalid");
  return value;
}

function revocationReason(revocations: Revocation[], permit: Permit, now: string): string | null {
  const at = Date.parse(now);
  for (const revocation of revocations) {
    if (!verifyRevocation(revocation)) return "revocation_invalid";
    if (revocation.publicKey !== permit.publicKey || revocation.firmId !== permit.firmId) continue;
    if (Date.parse(revocation.revokedAt) > at) continue;
    if (revocation.targetType === "permit" && revocation.targetId === permit.id) return "permit_revoked";
    if (revocation.targetType === "agent" && revocation.targetId === permit.agentId) return "agent_revoked";
  }
  return null;
}

function issueToolPermit(mandate: TreasuryMandate, tool: TreasuryTool, caseRef: string): Permit {
  const policy = parsePolicy(treasuryPolicy);
  return issuePermit(
    {
      id: `pm_no_${tool.slice(0, 12)}_${caseRef.toLowerCase().replace(/-/g, "").slice(0, 12)}`,
      firmId: mandate.firmId,
      agentId: mandate.agentId,
      taskClass: "treasury_fixture",
      tools: [tool],
      issuedAt: mandate.issuedAt,
      expiresAt: mandate.expiresAt,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
}

function actionFor(permit: Permit, call: TreasuryCall) {
  return {
    firmId: FIRM_ID,
    firmLabel: FIRM_LABEL,
    agentId: AGENT_ID,
    agentRole: AGENT_ROLE,
    agentVersion: AGENT_VERSION,
    permitId: permit.id,
    tool: call.tool,
    args: actionArgs(call),
  };
}

function actionArgs(call: TreasuryCall): Record<string, unknown> {
  return { caseRef: call.caseRef, request: call.request };
}

function stamp(call: TreasuryCall): string {
  const hash = digest(canonical({ tool: call.tool, caseRef: call.caseRef, request: call.request })).slice(7, 27);
  if (!OPAQUE_ID.test(`pm_${hash}`)) throw new Error("permit_id");
  return hash;
}

function shift(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

export function policyOf(): Policy {
  return parsePolicy(treasuryPolicy);
}
