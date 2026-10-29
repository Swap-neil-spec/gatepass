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
    description: "Draft a status note on a synthetic transfer. Standing under the Demo BD ops playbook. Nothing is sent.",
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
        unattended: { type: "boolean" },
      },
      additionalProperties: false,
    },
  },
] as const;

export function toolList() {
  return TOOLS.map((tool) => ({ ...tool }));
}

export function createDemoSession(): Gateway {
  const gateway = createGateway({ policy, playbook });
  gateway.assignPlaybook(DEMO_AGENT, "pb_demo_bd_ops");
  return gateway;
}

export async function callDemoTool(
  gateway: Gateway,
  name: string,
  raw: Record<string, unknown>,
): Promise<{ isError: boolean; text: string }> {
  const agentId = typeof raw.agentId === "string" ? raw.agentId : DEMO_AGENT;
  const decision = raw.gatepassDecision === "approve" || raw.gatepassDecision === "deny" ? raw.gatepassDecision : undefined;
  const unattended = raw.unattended === true;
  const args = { ...raw };
  delete args.agentId;
  delete args.gatepassDecision;
  delete args.unattended;

  if (name === "draft_status_update") {
    const tool = wrapTool(
      {
        name: "draft_status",
        argsSchema: { required: ["caseRef", "body"], types: { caseRef: "string", body: "string" } },
        risk: "low",
        policyId: "tier-synthetic-v1",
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
      execute: () => ({ drafted: true }),
    });
    return render(result);
  }

  if (name === "close_case") {
    const tool = wrapTool(
      {
        name: "close_transfer",
        argsSchema: {
          required: ["caseRef", "clearingConfirmed"],
          types: { caseRef: "string", clearingConfirmed: "boolean" },
        },
        risk: "high",
        policyId: "tier-synthetic-v1",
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
      execute: () => ({ closed: false, shadow: true }),
    });
    return render(result);
  }

  return { isError: true, text: "Unknown tool." };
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
