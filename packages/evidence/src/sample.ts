import { createRequire } from "node:module";
import {
  createGateway,
  demoPrivateKey,
  issuePermit,
  loadPlaybook,
  parsePolicy,
  type DecisionRecordDoc,
  type Permit,
  type Playbook,
  type Revocation,
} from "@gatepass/kit";
import { recordOutcome, type OutcomeEntry } from "@gatepass/mcp-gatepass/sep2848";

const require = createRequire(import.meta.url);
const policyJson = require("@gatepass/kit/policy/tier.json") as unknown;
const playbookJson = require("@gatepass/kit/policy/playbook-tier.json") as unknown;

export interface DeskDecision {
  record: DecisionRecordDoc;
  args: Record<string, unknown>;
  reason?: string;
  scenario?: string;
  systemClass?: string | null;
}

export interface EvidenceDesk {
  sample: true;
  note: string;
  firmId: string;
  firmLabel: string;
  namespaceId: string;
  approverLabel: string;
  playbook: Playbook;
  permits: Permit[];
  revocations: Revocation[];
  decisions: DeskDecision[];
  outcomes: OutcomeEntry[];
}

const FIRM = "firm_demo_bd";
const LABEL = "Demo BD (synthetic)";

export async function sampleDesk(): Promise<EvidenceDesk> {
  const policy = parsePolicy(policyJson);
  const playbook = loadPlaybook(playbookJson);
  const gateway = createGateway({ policy: policyJson, playbook: playbookJson, namespace: "ns_demo_bd", firmId: FIRM, firmLabel: LABEL });
  gateway.assignPlaybook("drafter-02", playbook.id);
  const draftArgs = { caseRef: "ACAT-1182", body: "still at the prior firm" };
  await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: draftArgs,
    now: "2026-10-28T18:02:14.000Z",
    execute: () => ({ drafted: true }),
  });
  const closeArgs = { caseRef: "ACAT-1182", clearingConfirmed: false };
  await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "close_transfer",
    args: closeArgs,
    now: "2026-10-28T18:05:00.000Z",
    execute: () => ({ closed: false }),
  });
  const sendArgs = { caseRef: "ACAT-1182", template: "pending_at_clearing" };
  await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args: sendArgs,
    now: "2026-10-28T18:10:00.000Z",
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ queued: true, shadow: true }),
  });
  const revocation = gateway.revokeAgent("drafter-02", "2026-10-28T19:00:00.000Z");
  const decisions: DeskDecision[] = gateway.decisionDocs().map((record) => ({ record, args: argsFor(record, draftArgs, closeArgs, sendArgs) }));
  const send = decisions.find((row) => row.record.tool === "send_status");
  const outcome = recordOutcome(gateway, {
    id: "oc_sample01",
    taskId: "task_sample",
    contextId: "ctx_sample",
    tool: "send_status",
    argsHash: send?.record.argsHash ?? "",
    disposition: "approved-executed",
    decisionRecordId: send?.record.id ?? null,
    invoked: true,
    at: "2026-10-28T18:10:01.000Z",
  });
  const permit = issuePermit(
    {
      id: "pm_drafter_02",
      firmId: FIRM,
      agentId: "drafter-02",
      taskClass: "acat_status",
      tools: playbook.tools.map((tool) => tool.name),
      issuedAt: "2026-10-28T14:00:00.000Z",
      expiresAt: "2026-11-03T22:00:00.000Z",
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
  return {
    sample: true,
    note: "Synthetic Demo BD. No customers. No client records. The names are fixtures.",
    firmId: FIRM,
    firmLabel: LABEL,
    namespaceId: "ns_demo_bd",
    approverLabel: "J. Rivera, Ops",
    playbook,
    permits: [permit],
    revocations: [revocation],
    decisions,
    outcomes: [outcome],
  };
}

export function approverIds(playbook: Playbook): string[] {
  return [...playbook.approverIds];
}

function argsFor(
  record: DecisionRecordDoc,
  draftArgs: Record<string, unknown>,
  closeArgs: Record<string, unknown>,
  sendArgs: Record<string, unknown>,
): Record<string, unknown> {
  if (record.tool === "draft_status") return draftArgs;
  if (record.tool === "close_transfer") return closeArgs;
  if (record.tool === "send_status") return sendArgs;
  if (record.result === "revoked") return { targetType: "agent", targetId: "drafter-02", caseRef: "REVOKE-DEMO" };
  return { caseRef: record.caseRef };
}
