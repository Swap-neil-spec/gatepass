import { Agent, RunContext, ToolGuardrailFunctionOutputFactory, defineToolInputGuardrail, tool } from "@openai/agents";
import { z } from "zod";
import { ExactGate } from "./gate.js";

const argsSchema = z.object({ amount: z.string(), currency: z.string() });

export function gatedWireTool(gate: ExactGate, receipts: Map<string, unknown>) {
  const guardrail = defineToolInputGuardrail({
    name: "gatepass-exact-receipt",
    run: async (data) => {
      const raw = typeof data.toolCall.arguments === "string" ? JSON.parse(data.toolCall.arguments) : data.toolCall.arguments;
      const callId = data.toolCall.callId ?? data.toolCall.id ?? "";
      const decision = gate.check("send_wire", raw, receipts.get(String(callId)));
      if (!decision.ok) return ToolGuardrailFunctionOutputFactory.rejectContent(decision.reason);
      return ToolGuardrailFunctionOutputFactory.allow({ argsHash: decision.output });
    },
  });
  return tool({
    name: "send_wire",
    description: "Send a wire after an exact-action receipt.",
    parameters: argsSchema,
    needsApproval: true,
    inputGuardrails: [guardrail],
    execute: async (input) => {
      const decision = gate.run("send_wire", input, receipts.get("execute"));
      if (!decision.ok) return `blocked:${decision.reason}`;
      return decision.output ?? "sent";
    },
  });
}

export async function resumeApprovedCall(gate: ExactGate, args: { amount: string; currency: string }, receipt: unknown) {
  const receipts = new Map<string, unknown>([["execute", receipt], ["call-1", receipt]]);
  const wired = gatedWireTool(gate, receipts);
  const agent = new Agent({ name: "desk", instructions: "Use send_wire only with a receipt.", tools: [wired] });
  const guardrail = wired.inputGuardrails?.[0];
  if (!guardrail) throw new Error("guardrail_missing");
  const verdict = await guardrail.run({
    context: new RunContext(),
    agent,
    toolCall: { type: "function_call", callId: "call-1", name: "send_wire", arguments: JSON.stringify(args) },
  });
  if (verdict.behavior.type !== "allow") return { ok: false, reason: verdict.behavior.type === "rejectContent" ? verdict.behavior.message : "blocked", forwarded: false };
  const output = await wired.invoke(new RunContext(), JSON.stringify(args));
  return { ok: true, reason: "ok", forwarded: true, output };
}

const gate = new ExactGate();
const args = { amount: "250.00", currency: "USD" };
const receipts = new Map<string, unknown>();
const wired = gatedWireTool(gate, receipts);
const agent = new Agent({ name: "desk", instructions: "gate", tools: [wired] });
const denied = await wired.inputGuardrails![0]!.run({
  context: new RunContext(),
  agent,
  toolCall: { type: "function_call", callId: "call-0", name: "send_wire", arguments: JSON.stringify(args) },
});
const receipt = gate.issue("send_wire", args, "rec-openai-1");
const allowed = await resumeApprovedCall(gate, args, receipt);
process.stdout.write(`${JSON.stringify({ adapter: "openai-agents", sdk: "0.24.0", denied: denied.behavior, allowed, forwarded: gate.calls })}\n`);
