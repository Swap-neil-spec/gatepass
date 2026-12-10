import { createRequire } from "node:module";
import {
  canonical,
  createGateway,
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  demoPrivateKey,
  digest,
  issueApproval,
  issuePermit,
  loadPlaybook,
  parsePolicy,
  type Approval,
} from "@gatepass/kit";
import { recordOutcome, type Disposition, type OutcomeEntry } from "@gatepass/mcp-gatepass/sep2848";
import type { DeskDecision, EvidenceDesk } from "./sample.js";

const require = createRequire(import.meta.url);
const policyJson = require("@gatepass/kit/policy/restricted.json") as unknown;
const playbookJson = require("@gatepass/kit/policy/playbook-restricted.json") as unknown;

export const RESTRICTED_AGENT_ID = "pay_clerk_01";
export const RESTRICTED_PLAYBOOK_ID = "pb_synthetic_bd_restricted";
export const RESTRICTED_DAY = "2026-12-10";

const FIRM = "firm_synthetic_bd";
const LABEL = "Synthetic Demo BD";
const AGENT = RESTRICTED_AGENT_ID;
const ROLE = "clerk";
const ISSUED = "2026-12-10T14:00:00.000Z";
const EXPIRES = "2026-12-17T22:00:00.000Z";

const PAYMENT = {
  caseRef: "PAY-4401",
  amount: "250.00",
  currency: "usd",
  destination: "acct_synthetic_vendor",
};
const PAYMENT_DRIFT = {
  caseRef: "PAY-4401",
  amount: "250.01",
  currency: "usd",
  destination: "acct_synthetic_vendor",
};
const ACCOUNT = {
  caseRef: "ACCT-4402",
  accountRef: "acct_synthetic_001",
  instruction: "hold_distributions",
};
const ORDER = {
  caseRef: "ORD-4403",
  symbol: "SYNTH",
  side: "buy",
  quantity: "1",
};
const NOTE = {
  caseRef: "EXC-4400",
  note: "SYNTHETIC exception note",
};

type Scenario = "narrow_read" | "deny_without_dr" | "approve_exact" | "drift_rejected" | "revocation" | "kill_switch";

export async function restrictedDesk(): Promise<EvidenceDesk> {
  const policy = parsePolicy(policyJson);
  const playbook = loadPlaybook(playbookJson);
  const gateway = createGateway({
    policy: policyJson,
    playbook: playbookJson,
    namespace: "ns_synthetic_bd",
    firmId: FIRM,
    firmLabel: LABEL,
    issuedAt: ISSUED,
    expiresAt: EXPIRES,
    taskClass: "restricted_ops",
  });
  gateway.assignPlaybook(AGENT, playbook.id);
  const permit = issuePermit(
    {
      id: `pm_${AGENT}`,
      firmId: FIRM,
      agentId: AGENT,
      taskClass: "restricted_ops",
      tools: playbook.tools.map((tool) => tool.name),
      issuedAt: ISSUED,
      expiresAt: EXPIRES,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
  const paymentApproval = issueApproval({
    id: "ap_pay_exact",
    action: {
      firmId: FIRM,
      firmLabel: LABEL,
      agentId: AGENT,
      agentRole: ROLE,
      agentVersion: "v1.4",
      permitId: permit.id,
      tool: "submit_vendor_payment",
      args: PAYMENT,
    },
    permit,
    approverId: DEMO_APPROVER_ID,
    approverLabel: DEMO_APPROVER_LABEL,
    decision: "approve",
    decidedAt: "2026-12-10T15:02:50.000Z",
    approvalWindowSeconds: policy.approvalWindowSeconds,
    privateKey: demoPrivateKey("approver"),
  });
  const decisions: DeskDecision[] = [];
  const outcomes: OutcomeEntry[] = [];
  let outcomeSeq = 1;

  async function step(input: {
    tool: string;
    args: Record<string, unknown>;
    now: string;
    scenario: Scenario;
    reason: string;
    systemClass: string | null;
    decision?: "approve";
    presence?: "webauthn_local";
    priorApproval?: Approval;
    run: boolean;
    disposition?: Disposition;
  }): Promise<void> {
    let ran = false;
    const result = await gateway.invoke({
      agentId: AGENT,
      agentRole: ROLE,
      tool: input.tool,
      args: input.args,
      now: input.now,
      decision: input.decision,
      presence: input.presence,
      priorApproval: input.priorApproval,
      execute: () => {
        ran = true;
        return { shadow: true, sent: false };
      },
    });
    const expectStatus = input.run ? "done" : "denied";
    if (result.status !== expectStatus || ran !== input.run) {
      throw new Error(`status:${input.scenario}:${result.status}:${result.reason}`);
    }
    const record = gateway.decisionDocs().at(-1);
    const logged = gateway.decisions().at(-1);
    if (!record || !logged || logged.reason !== input.reason) {
      throw new Error(`reason:${input.scenario}:${logged?.reason ?? "missing"}`);
    }
    if (digest(canonical(input.args)) !== record.argsHash) throw new Error(`args_hash:${input.scenario}`);
    if (input.scenario === "approve_exact" && record.approverId !== DEMO_APPROVER_ID) throw new Error("approver_missing");
    if (input.scenario !== "approve_exact" && record.approverId !== null) throw new Error("approver_unexpected");
    decisions.push({
      record,
      args: input.args,
      reason: input.reason,
      scenario: input.scenario,
      systemClass: input.systemClass,
    });
    if (!input.disposition) return;
    outcomes.push(
      recordOutcome(gateway, {
        id: `oc_restricted_${String(outcomeSeq).padStart(2, "0")}`,
        taskId: "task_synthetic",
        contextId: "ctx_synthetic",
        tool: input.tool,
        argsHash: record.argsHash,
        disposition: input.disposition,
        decisionRecordId: record.id,
        invoked: input.disposition === "approved-executed",
        at: input.now.replace(":00.000Z", ":01.000Z"),
      }),
    );
    outcomeSeq += 1;
  }

  await step({
    tool: "read_exception_note",
    args: NOTE,
    now: "2026-12-10T15:00:00.000Z",
    scenario: "narrow_read",
    reason: "standing_policy",
    systemClass: null,
    run: true,
  });
  await step({
    tool: "submit_vendor_payment",
    args: PAYMENT,
    now: "2026-12-10T15:01:00.000Z",
    scenario: "deny_without_dr",
    reason: "restricted_class_approval_missing",
    systemClass: "payment",
    run: false,
  });
  await step({
    tool: "submit_vendor_payment",
    args: PAYMENT,
    now: "2026-12-10T15:02:00.000Z",
    scenario: "approve_exact",
    reason: "approved",
    systemClass: "payment",
    decision: "approve",
    presence: "webauthn_local",
    run: true,
    disposition: "approved-executed",
  });
  await step({
    tool: "submit_vendor_payment",
    args: PAYMENT_DRIFT,
    now: "2026-12-10T15:03:00.000Z",
    scenario: "drift_rejected",
    reason: "arguments_changed",
    systemClass: "payment",
    priorApproval: paymentApproval,
    run: false,
  });
  await step({
    tool: "update_account_instruction",
    args: ACCOUNT,
    now: "2026-12-10T15:04:00.000Z",
    scenario: "deny_without_dr",
    reason: "restricted_class_approval_missing",
    systemClass: "account_modification",
    run: false,
  });
  await step({
    tool: "update_account_instruction",
    args: ACCOUNT,
    now: "2026-12-10T15:05:00.000Z",
    scenario: "approve_exact",
    reason: "approved",
    systemClass: "account_modification",
    decision: "approve",
    presence: "webauthn_local",
    run: true,
    disposition: "approved-executed",
  });
  await step({
    tool: "enter_order",
    args: ORDER,
    now: "2026-12-10T15:06:00.000Z",
    scenario: "deny_without_dr",
    reason: "restricted_class_approval_missing",
    systemClass: "trading",
    run: false,
  });
  const revocation = gateway.revokeAgent(AGENT, "2026-12-10T15:07:00.000Z");
  const revoked = gateway.decisionDocs().at(-1);
  const revokeArgs = { targetType: "agent", targetId: AGENT, caseRef: "REVOKE-DEMO" };
  if (!revoked || digest(canonical(revokeArgs)) !== revoked.argsHash) throw new Error("args_hash:revocation");
  decisions.push({
    record: revoked,
    args: revokeArgs,
    reason: "agent_revoked",
    scenario: "revocation",
    systemClass: null,
  });
  await step({
    tool: "submit_vendor_payment",
    args: PAYMENT,
    now: "2026-12-10T15:08:00.000Z",
    scenario: "kill_switch",
    reason: "agent_revoked",
    systemClass: "payment",
    decision: "approve",
    presence: "webauthn_local",
    run: false,
  });

  return {
    sample: true,
    note: "SYNTHETIC. Synthetic Demo BD. No customers. No client records. The names are fixtures.",
    firmId: FIRM,
    firmLabel: LABEL,
    namespaceId: "ns_synthetic_bd",
    approverLabel: DEMO_APPROVER_LABEL,
    playbook,
    permits: [permit],
    revocations: [revocation],
    decisions,
    outcomes,
  };
}
