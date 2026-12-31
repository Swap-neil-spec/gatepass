import Anthropic from "@anthropic-ai/sdk";
import type { ToolUseBlock } from "@anthropic-ai/sdk/resources/messages";
import { ExactGate, receiptFrom } from "./gate.js";

export function executeToolUse(gate: ExactGate, block: ToolUseBlock, receipt: unknown) {
  if (block.type !== "tool_use") return { ok: false, reason: "not_tool_use", forwarded: false };
  const input = block.input && typeof block.input === "object" ? (block.input as Record<string, unknown>) : {};
  return gate.run(block.name, input, receipt ?? receiptFrom(input.gatepass));
}

export function messagesClient() {
  return new Anthropic({ apiKey: "local-fixture" });
}

const gate = new ExactGate();
const client = messagesClient();
const args = { amount: "250.00", currency: "USD" };
const block = { type: "tool_use", id: "toolu_1", name: "send_wire", input: args } as ToolUseBlock;
const denied = executeToolUse(gate, block, undefined);
const receipt = gate.issue("send_wire", args, "rec-anthropic-1");
const allowed = executeToolUse(gate, block, receipt);
process.stdout.write(`${JSON.stringify({ adapter: "anthropic-messages", sdk: client.constructor.name, denied, allowed, forwarded: gate.calls })}\n`);
