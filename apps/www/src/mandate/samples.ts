import tierPolicy from "../../../../packages/kit/policy/tier.json";
import {
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  SAMPLE_CASE,
  SAMPLE_FIRM_LABEL,
  SAMPLE_NOW,
  buildSamePartyDecision,
  demoApproverKeys,
  demoPrivateKey,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  parsePolicy,
  revokeDecisionRecord,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import type { ActionCall, Permit, Policy } from "@gatepass/kit";
import { sharedRevokedDecision, sharedSampleDecision } from "../../../verify/src/sample.js";
import {
  chainFromRecord,
  onBeforeGraph,
  registerArgs,
  type MandateEdge,
  type MandateGraph,
  type MandateNode,
} from "./model.js";

export const SAMPLE_IDS = ["acat", "drop", "revoke", "auditor", "same"] as const;
export type SampleId = (typeof SAMPLE_IDS)[number];

export const SAMPLE_LABEL: Record<SampleId, string> = {
  acat: "Wire / ACAT",
  drop: "Prod DROP",
  revoke: "Revoke fan-out",
  auditor: "Auditor pull",
  same: "Same party",
};

const ISSUED_AT = "2026-10-28T14:00:00.000Z";
const EXPIRES_AT = "2026-11-03T22:00:00.000Z";
const DECIDED_AT = "2026-10-28T18:02:11.000Z";

const ACAT_ARGS = { caseRef: SAMPLE_CASE, template: "pending_at_clearing" };
const DROP_ARGS = { caseRef: "DROP-4410", statement: "DROP TABLE accounts", target: "prod" };
const SECOND_ARGS = { caseRef: SAMPLE_CASE, template: "settled_at_clearing" };

let cache: Record<SampleId, MandateGraph> | null = null;
let dropDoc: DecisionRecordDoc | null = null;
let secondRevokeDoc: DecisionRecordDoc | null = null;

export function ensureRegistry(): void {
  sampleGraph("acat");
}

export function sampleGraph(id: SampleId): MandateGraph {
  if (!cache) cache = buildAll();
  return cache[id];
}

function buildAll(): Record<SampleId, MandateGraph> {
  registerArgs(ACAT_ARGS);
  registerArgs(DROP_ARGS);
  registerArgs(SECOND_ARGS);
  const acat = sharedSampleDecision();
  const drop = denialRecord(acat);
  const head = sharedRevokedDecision();
  const second = secondRevoke(acat);
  const same = buildSamePartyDecision(tierPolicy);
  return {
    acat: retitle(chainFromRecord(acat, "Valid"), "acat", SAMPLE_LABEL.acat, "Fixture case ACAT-1182. Exact args are the ones bound by the hash."),
    drop: retitle(
      chainFromRecord(drop, "Valid"),
      "drop",
      SAMPLE_LABEL.drop,
      "The policy denies delete_customer. The signed record of that denial is Valid.",
    ),
    revoke: fanout(head, second),
    auditor: auditor(acat, drop, head),
    same: retitle(
      chainFromRecord(same, "Rejected"),
      "same",
      SAMPLE_LABEL.same,
      "The requester and the approver are the same party. The record is Rejected.",
    ),
  };
}

function retitle(graph: MandateGraph, id: string, title: string, lede: string): MandateGraph {
  return { ...graph, id, title, lede };
}

function fanout(head: DecisionRecordDoc, second: DecisionRecordDoc): MandateGraph {
  const left = chainFromRecord(head, "Revoked", { prefix: "a:", orderBase: 0 });
  const right = chainFromRecord(second, "Revoked", { prefix: "b:", orderBase: 10 });
  const nodes = [...left.nodes, ...right.nodes].filter((node) => node.kind !== "revoke");
  const edges = [...left.edges, ...right.edges].filter((edge) => edge.kind !== "revokes");
  const revokeId = "revoke:fanout";
  nodes.push({
    id: revokeId,
    kind: "revoke",
    title: "Revoke",
    subtitle: "Authority withdrawn",
    tone: "risk",
    lane: "above",
    order: 0,
    anchor: left.focusId ?? undefined,
    fields: [
      { label: "Effect", value: "Dependent records are Revoked." },
      { label: "Head record", value: "fixture record", mono: true },
      { label: "Also revoked", value: "fixture record", mono: true },
    ],
    search: `revoke ${head.id} ${second.id}`,
  });
  for (const focus of [left.focusId, right.focusId]) {
    if (!focus) continue;
    edges.push({ id: `e:revokes:${focus}`, from: revokeId, to: focus, kind: "revokes", label: "revokes", tone: "risk" });
  }
  return {
    id: "revoke",
    title: SAMPLE_LABEL.revoke,
    lede: "One revoke reaches two dependent records. Both are Revoked. The link is the head record.",
    synthetic: true,
    state: "ready",
    banner: "Revoked. The signature on the head record still matches. This authority no longer stands.",
    nodes,
    edges,
    focusId: left.focusId,
    tamperableId: null,
    sharePayload: JSON.stringify(head),
  };
}

function auditor(acat: DecisionRecordDoc, drop: DecisionRecordDoc, head: DecisionRecordDoc): MandateGraph {
  const parts = [
    chainFromRecord(acat, "Valid", { prefix: "a:", orderBase: 0 }),
    chainFromRecord(drop, "Valid", { prefix: "d:", orderBase: 10 }),
    chainFromRecord(head, "Revoked", { prefix: "r:", orderBase: 20 }),
  ];
  const nodes: MandateNode[] = [];
  const edges: MandateEdge[] = [];
  for (const part of parts) {
    nodes.push(...part.nodes);
    edges.push(...part.edges);
  }
  return {
    id: "auditor",
    title: SAMPLE_LABEL.auditor,
    lede: "Three sealed records in this fixture. Open one for the exact args. The link is the Valid record.",
    synthetic: true,
    state: "partial",
    banner: "Three sealed records. The denial has no presence on the record. Open one for the exact args.",
    nodes,
    edges,
    focusId: parts[0]?.focusId ?? null,
    tamperableId: parts[0]?.focusId ?? null,
    sharePayload: JSON.stringify(acat),
  };
}

function denialRecord(acat: DecisionRecordDoc): DecisionRecordDoc {
  if (dropDoc) return dropDoc;
  const policy = parsePolicy(tierPolicy);
  const permit = openPermit(policy, {
    id: "pm_drop_deny",
    agentId: "migrator-03",
    taskClass: "prod_schema",
    tools: ["delete_customer"],
  });
  const action = call(permit, "migrator", "delete_customer", DROP_ARGS);
  const receipt = issueReceipt({
    id: "gp_rc_DROP4410",
    policy,
    action,
    permit,
    now: SAMPLE_NOW,
    result: "denied",
    prevHash: null,
    synthetic: true,
    caseRef: "DROP-4410",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  dropDoc = issueDecisionRecord({
    id: "dr_sample_drop",
    receipt,
    namespaceId: acat.namespaceId,
    profileId: acat.profileId,
    playbookId: acat.playbookId,
    playbookVersion: acat.playbookVersion,
    policyId: acat.policyId,
    policyVersion: acat.policyVersion,
    prevHash: null,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return dropDoc;
}

function secondRevoke(acat: DecisionRecordDoc): DecisionRecordDoc {
  if (secondRevokeDoc) return secondRevokeDoc;
  const policy = parsePolicy(tierPolicy);
  const permit = openPermit(policy, {
    id: "pm_acat_settled",
    agentId: acat.agentId,
    taskClass: "acat_status",
    tools: ["send_status"],
  });
  const action = call(permit, "drafter", "send_status", SECOND_ARGS);
  const approval = issueApproval({
    id: "ap_acat_settled",
    action,
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: DECIDED_AT,
    approvalWindowSeconds: policy.approvalWindowSeconds,
    privateKey: demoPrivateKey("approver"),
  });
  const receipt = issueReceipt({
    id: "gp_rc_ACATB",
    policy,
    action,
    permit,
    approval,
    approverKeys: demoApproverKeys(),
    now: SAMPLE_NOW,
    result: "would_have_sent",
    prevHash: null,
    synthetic: true,
    caseRef: SAMPLE_CASE,
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  const prior = issueDecisionRecord({
    id: "dr_sample_acat_b",
    receipt,
    namespaceId: acat.namespaceId,
    profileId: acat.profileId,
    playbookId: acat.playbookId,
    playbookVersion: acat.playbookVersion,
    policyId: acat.policyId,
    policyVersion: acat.policyVersion,
    prevHash: null,
    presence: "software",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  secondRevokeDoc = revokeDecisionRecord({
    id: "dr_sample_acat_b_revoke",
    prior,
    at: "2026-10-29T20:16:00.000Z",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  return secondRevokeDoc;
}

function openPermit(policy: Policy, input: { id: string; agentId: string; taskClass: string; tools: string[] }): Permit {
  const firmId = sharedSampleDecision().firmId;
  return issuePermit(
    {
      ...input,
      firmId,
      issuedAt: ISSUED_AT,
      expiresAt: EXPIRES_AT,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
}

function call(permit: Permit, agentRole: string, tool: string, args: Record<string, unknown>): ActionCall {
  return {
    firmId: permit.firmId,
    firmLabel: SAMPLE_FIRM_LABEL,
    agentId: permit.agentId,
    agentRole,
    agentVersion: "v1.4",
    permitId: permit.id,
    tool,
    args,
  };
}

onBeforeGraph(() => {
  ensureRegistry();
});
