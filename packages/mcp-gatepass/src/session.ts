import { createRequire } from "node:module";
import { createGateway, wrapTool, type Gateway, type InvokeResult } from "@gatepass/kit";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;

export const DEMO_NOW = "2026-10-28T18:02:14.000Z";
export const DEMO_AGENT = "drafter-02";

const TOOLS = [
  {
    name: "draft_status_update",
    description: "Draft a status note on a synthetic transfer. Standing under the Sample desk ops playbook. Nothing is sent.",
    inputSchema: {
      type: "object",
      required: ["caseRef", "body"],
      properties: {
        caseRef: { type: "string" },
        body: { type: "string" },
        agentId: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "send_status",
    description: "Ask to send a synthetic status. The playbook routes this to the reviewer queue. Nothing is sent.",
    inputSchema: {
      type: "object",
      required: ["caseRef", "template"],
      properties: {
        caseRef: { type: "string" },
        template: { type: "string" },
        agentId: { type: "string" },
        gatepassDecision: { type: "string", enum: ["approve", "deny"] },
        presence: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "send_client_message",
    description: "Ask to send a synthetic client note. The playbook treats the arguments as one exact call. Nothing is sent.",
    inputSchema: {
      type: "object",
      required: ["caseRef", "body"],
      properties: {
        caseRef: { type: "string" },
        body: { type: "string" },
        agentId: { type: "string" },
        gatepassDecision: { type: "string", enum: ["approve", "deny"] },
        presence: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "consent_close",
    description: "Ask to close a synthetic transfer by form consent. Accept writes an exact-arg Decision Record. Decline writes a signed refusal. Nothing is sent.",
    inputSchema: {
      type: "object",
      required: ["caseRef", "clearingConfirmed"],
      properties: {
        caseRef: { type: "string" },
        clearingConfirmed: { type: "boolean" },
        agentId: { type: "string" },
        presence: { type: "string" },
        unattended: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "close_case",
    description: "Ask to close a synthetic transfer. Needs a person and clearingConfirmed true. The stub does not contact a counterparty.",
    inputSchema: {
      type: "object",
      required: ["caseRef", "clearingConfirmed"],
      properties: {
        caseRef: { type: "string" },
        clearingConfirmed: { type: "boolean" },
        agentId: { type: "string" },
        gatepassDecision: { type: "string", enum: ["approve", "deny"] },
        presence: { type: "string" },
        unattended: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "assign_playbook",
    description: "Seat another synthetic agent on the standing profile and playbook for this desk. Does not start a new policy.",
    inputSchema: {
      type: "object",
      required: ["agentId"],
      properties: {
        agentId: { type: "string" },
        playbookId: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_governance_profile",
    description: "Return the standing profile for this desk: approvers, risk classes, retention, and default playbook. No search.",
    inputSchema: {
      type: "object",
      properties: {
        agentId: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_decision_log",
    description: "List active decisions for this namespace. Set includeForgotten true to keep the audit rows that were soft-forgotten.",
    inputSchema: {
      type: "object",
      properties: {
        agentId: { type: "string" },
        caseRef: { type: "string" },
        includeForgotten: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "forget_decision",
    description: "Hide one decision from active recall. The audit row stays. This does not delete evidence.",
    inputSchema: {
      type: "object",
      required: ["decisionId"],
      properties: {
        decisionId: { type: "string" },
      },
      additionalProperties: false,
    },
  },
] as const;

export function toolList() {
  return TOOLS.map((tool) => ({ ...tool }));
}

export type ApprovalRoute = "reviewer" | "attended" | "transaction";

const GATED: Record<
  string,
  { required: string[]; types: Record<string, "string" | "boolean"> }
> = {
  close_transfer: {
    required: ["caseRef", "clearingConfirmed"],
    types: { caseRef: "string", clearingConfirmed: "boolean" },
  },
  send_status: {
    required: ["caseRef", "template"],
    types: { caseRef: "string", template: "string" },
  },
  send_client_message: {
    required: ["caseRef", "body"],
    types: { caseRef: "string", body: "string" },
  },
};

export const ROUTED_MCP: Record<string, string> = {
  consent_close: "close_transfer",
  close_case: "close_transfer",
  send_status: "send_status",
  send_client_message: "send_client_message",
};

export function gateArgSpec(gateName: string): { required: string[]; types: Record<string, "string" | "boolean"> } | null {
  return GATED[gateName] ?? null;
}

export function routeForGate(gateName: string): ApprovalRoute | null {
  const tools = (playbook as { tools?: Array<{ name?: string; route?: string }> }).tools ?? [];
  const route = tools.find((tool) => tool.name === gateName)?.route;
  if (route === "reviewer" || route === "attended" || route === "transaction") return route;
  return null;
}

export interface GatedRun {
  isError: boolean;
  text: string;
  result: InvokeResult | null;
}

export async function runGated(
  gateway: Gateway,
  gateName: string,
  raw: Record<string, unknown>,
  execute?: (args: Record<string, unknown>) => unknown,
): Promise<GatedRun> {
  const spec = GATED[gateName];
  if (!spec) return { isError: true, text: "Unknown tool.", result: null };
  if (typeof raw.namespaceId === "string" && raw.namespaceId !== gateway.namespace().id) {
    return { isError: true, text: "Denied (namespace_mismatch).", result: null };
  }
  const agentId = typeof raw.agentId === "string" ? raw.agentId : DEMO_AGENT;
  const decision = raw.gatepassDecision === "approve" || raw.gatepassDecision === "deny" ? raw.gatepassDecision : undefined;
  const unattended = raw.unattended === true;
  const args = { ...raw };
  delete args.agentId;
  delete args.gatepassDecision;
  delete args.unattended;
  delete args.presenceStub;
  delete args.presence;
  const presence = raw.presence === "webauthn_local" ? "webauthn_local" as const : "software" as const;
  const tool = wrapTool(
    {
      name: gateName,
      argsSchema: spec,
      risk: "high",
      policyId: "tier-sample-v1",
    },
    gateway,
  );
  const result = await tool.invoke({
    agentId,
    agentRole: agentId.startsWith("scout") ? "scout" : "drafter",
    args,
    now: DEMO_NOW,
    unattended,
    decision,
    presence,
    execute: execute ?? (() => (gateName === "close_transfer" ? { closed: false, shadow: true } : { queued: true, shadow: true })),
  });
  const rendered = withDecision(gateway, result, render(result));
  return { ...rendered, result };
}

export function createDemoSession(): Gateway {
  const gateway = createGateway({ policy, playbook });
  gateway.assignPlaybook(DEMO_AGENT, "pb_sample_desk_ops");
  return gateway;
}

export async function callDemoTool(
  gateway: Gateway,
  name: string,
  raw: Record<string, unknown>,
): Promise<{ isError: boolean; text: string }> {
  if (typeof raw.namespaceId === "string" && raw.namespaceId !== gateway.namespace().id) {
    return { isError: true, text: "Denied (namespace_mismatch)." };
  }
  const agentId = typeof raw.agentId === "string" ? raw.agentId : DEMO_AGENT;
  const decision = raw.gatepassDecision === "approve" || raw.gatepassDecision === "deny" ? raw.gatepassDecision : undefined;
  if (name === "assign_playbook") return assignPlaybook(gateway, raw);
  if (name === "get_governance_profile") return profileText(gateway, raw);
  if (name === "search_decision_log") return { isError: false, text: searchText(gateway, raw) };
  if (name === "forget_decision") return forgetText(gateway, raw);
  const unattended = raw.unattended === true;
  const args = { ...raw };
  delete args.agentId;
  delete args.gatepassDecision;
  delete args.unattended;
  delete args.presenceStub;
  delete args.presence;
  const presence = raw.presence === "webauthn_local" ? "webauthn_local" as const : "software" as const;

  if (name === "draft_status_update") {
    const tool = wrapTool(
      {
        name: "draft_status",
        argsSchema: { required: ["caseRef", "body"], types: { caseRef: "string", body: "string" } },
        risk: "low",
        policyId: "tier-sample-v1",
      },
      gateway,
    );
    const result = await tool.invoke({
      agentId,
      agentRole: agentId.startsWith("scout") ? "scout" : "drafter",
      args,
      now: DEMO_NOW,
      unattended,
      decision,
      presence,
      execute: () => ({ drafted: true }),
    });
    return withDecision(gateway, result, render(result));
  }

  if (name === "consent_close" || name === "close_case" || name === "send_status" || name === "send_client_message") {
    const gateName = ROUTED_MCP[name];
    if (!gateName) return { isError: true, text: "Unknown tool." };
    const ran = await runGated(gateway, gateName, raw);
    return { isError: ran.isError, text: ran.text };
  }

  return { isError: true, text: "Unknown tool." };
}

function assignPlaybook(gateway: Gateway, raw: Record<string, unknown>): { isError: boolean; text: string } {
  const agentId = typeof raw.agentId === "string" ? raw.agentId : "";
  const playbookId = typeof raw.playbookId === "string" ? raw.playbookId : "pb_sample_desk_ops";
  try {
    const seated = gateway.assignPlaybook(agentId, playbookId);
    return {
      isError: false,
      text: `Assigned ${seated.agentId} to ${seated.playbookName}. Profile ${seated.profileId}. Namespace ${seated.namespaceId}.`,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "denied";
    return { isError: true, text: `Denied (${reason}).` };
  }
}

function profileText(gateway: Gateway, raw: Record<string, unknown>): { isError: boolean; text: string } {
  const profile = gateway.profile();
  const agentId = typeof raw.agentId === "string" ? raw.agentId : "";
  const seated = agentId ? gateway.assignments().some((row) => row.agentId === agentId) : true;
  return {
    isError: false,
    text: `${JSON.stringify({ ...profile, agentId: agentId || null, seated })}\n`,
  };
}

function searchText(gateway: Gateway, raw: Record<string, unknown>): string {
  const rows = gateway.searchDecisions({
    agentId: typeof raw.agentId === "string" ? raw.agentId : undefined,
    caseRef: typeof raw.caseRef === "string" ? raw.caseRef : undefined,
    recall: raw.includeForgotten === true ? "audit" : "active",
  });
  if (rows.length === 0) return `No active rows in ${gateway.namespace().id}.`;
  return rows
    .map((row) =>
      [row.id, row.agentId, row.tool, row.caseRef, row.outcome, row.receiptId ?? "none", row.forgottenAt ? "forgotten" : "active"].join(" "),
    )
    .join("\n");
}

function forgetText(gateway: Gateway, raw: Record<string, unknown>): { isError: boolean; text: string } {
  if (typeof raw.decisionId !== "string" || raw.decisionId.length === 0) {
    return { isError: true, text: "Denied (decision_missing)." };
  }
  try {
    const row = gateway.forgetDecision(raw.decisionId, DEMO_NOW);
    return {
      isError: false,
      text: `Forgotten from active recall. Id ${row.id}. Audit kept. Namespace ${row.namespaceId}.`,
    };
  } catch {
    return { isError: true, text: "Denied (decision_missing)." };
  }
}

function withDecision(
  gateway: Gateway,
  result: InvokeResult,
  rendered: { isError: boolean; text: string },
): { isError: boolean; text: string } {
  const doc = result.receipt ? gateway.decisionDocs().find((row) => row.receiptId === result.receipt?.id) : undefined;
  if (!doc) return rendered;
  return { ...rendered, text: `${rendered.text}\n${JSON.stringify(doc)}` };
}

function render(result: InvokeResult): { isError: boolean; text: string } {
  if (result.status === "challenge") {
    return {
      isError: false,
      text: `Needs a person. Resend the same arguments with gatepassDecision set to approve or deny. Playbook ${result.playbookId}. Hash ${result.actionHash}.`,
    };
  }
  if (result.status === "denied") {
    const receipt = result.receipt ? ` Receipt ${result.receipt.id}.` : "";
    return { isError: true, text: `Denied (${result.reason}).${receipt} Playbook ${result.playbookId ?? "none"}.` };
  }
  return {
    isError: false,
    text: `Recorded ${result.receipt?.result}. Receipt ${result.receipt?.id}. Playbook ${result.playbookId}. The stub did not contact a counterparty.`,
  };
}
