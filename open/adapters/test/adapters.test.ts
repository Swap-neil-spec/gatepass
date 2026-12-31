import assert from "node:assert/strict";
import test from "node:test";
import type { ToolUseBlock } from "@anthropic-ai/sdk/resources/messages";
import { claudeHookOptions } from "../src/claude-agent.js";
import { executeToolUse } from "../src/anthropic-messages.js";
import { resumeApprovedCall, gatedWireTool } from "../src/openai-agents.js";
import { runLangGraph } from "../src/langgraph.js";
import { ExactGate } from "../src/gate.js";
import { Agent, RunContext } from "@openai/agents";

const args = { amount: "250.00", currency: "USD" };
const drift = { amount: "250.01", currency: "USD" };

async function claudeCall(gate: ExactGate, input: Record<string, unknown>) {
  const hook = claudeHookOptions(gate).hooks.PreToolUse[0]!.hooks[0]!;
  return hook(
    {
      hook_event_name: "PreToolUse",
      tool_name: "send_wire",
      tool_input: input,
      tool_use_id: "tool-1",
      session_id: "s",
      transcript_path: "/tmp/t",
      cwd: "/tmp",
    },
    "tool-1",
    { signal: new AbortController().signal },
  );
}

test("Claude Agent SDK PreToolUse refuses missing, drifted, and replayed receipts", async () => {
  const gate = new ExactGate();
  const missing = await claudeCall(gate, args);
  assert.equal(missing.hookSpecificOutput && "permissionDecision" in missing.hookSpecificOutput ? missing.hookSpecificOutput.permissionDecision : "", "deny");
  const receipt = gate.issue("send_wire", args, "rec-claude-test");
  const drifted = await claudeCall(gate, { ...drift, gatepass: { "com.usegatepass/receipt": receipt } });
  assert.equal(drifted.hookSpecificOutput && "permissionDecision" in drifted.hookSpecificOutput ? drifted.hookSpecificOutput.permissionDecision : "", "deny");
  const allowed = await claudeCall(gate, { ...args, gatepass: { "com.usegatepass/receipt": receipt } });
  assert.equal(allowed.hookSpecificOutput && "permissionDecision" in allowed.hookSpecificOutput ? allowed.hookSpecificOutput.permissionDecision : "", "allow");
  const replay = await claudeCall(gate, { ...args, gatepass: { "com.usegatepass/receipt": receipt } });
  assert.equal(replay.hookSpecificOutput && "permissionDecision" in replay.hookSpecificOutput ? replay.hookSpecificOutput.permissionDecision : "", "deny");
  assert.equal(gate.calls, 1);
});

test("Anthropic Messages tool loop refuses bypasses", () => {
  const gate = new ExactGate();
  const block = { type: "tool_use", id: "toolu_1", name: "send_wire", input: args } as ToolUseBlock;
  assert.equal(executeToolUse(gate, block, undefined).forwarded, false);
  const receipt = gate.issue("send_wire", args, "rec-anthropic-test");
  const drifted = { ...block, input: drift } as ToolUseBlock;
  assert.equal(executeToolUse(gate, drifted, receipt).forwarded, false);
  assert.equal(executeToolUse(gate, block, receipt).forwarded, true);
  assert.equal(executeToolUse(gate, block, receipt).reason, "replay");
  assert.equal(gate.calls, 1);
});

test("OpenAI Agents guardrail refuses bypasses and resumes an approved call", async () => {
  const gate = new ExactGate();
  const receipts = new Map<string, unknown>();
  const wired = gatedWireTool(gate, receipts);
  const agent = new Agent({ name: "desk", instructions: "gate", tools: [wired] });
  const missing = await wired.inputGuardrails![0]!.run({
    context: new RunContext(),
    agent,
    toolCall: { type: "function_call", callId: "call-0", name: "send_wire", arguments: JSON.stringify(args) },
  });
  assert.equal(missing.behavior.type, "rejectContent");
  const receipt = gate.issue("send_wire", args, "rec-openai-test");
  receipts.set("call-1", receipt);
  const drifted = await wired.inputGuardrails![0]!.run({
    context: new RunContext(),
    agent,
    toolCall: { type: "function_call", callId: "call-1", name: "send_wire", arguments: JSON.stringify(drift) },
  });
  assert.equal(drifted.behavior.type, "rejectContent");
  const allowed = await resumeApprovedCall(gate, args, receipt);
  assert.equal(allowed.forwarded, true);
  const replay = await resumeApprovedCall(gate, args, receipt);
  assert.equal(replay.forwarded, false);
  assert.equal(gate.calls, 1);
});

test("LangGraph interrupt holds the tool until an exact receipt resumes it", async () => {
  const gate = new ExactGate();
  const held = await runLangGraph(gate, args);
  assert.equal(held.forwarded, 0);
  const receipt = gate.issue("send_wire", args, "rec-langgraph-test");
  const drifted = await runLangGraph(gate, drift, receipt);
  assert.equal(String((drifted.resumed as { result?: string } | undefined)?.result ?? ""), "blocked:tampered");
  assert.equal(gate.calls, 0);
  const done = await runLangGraph(gate, args, receipt);
  assert.equal(done.forwarded, 1);
  const replay = await runLangGraph(gate, args, receipt);
  assert.equal(replay.forwarded, 1);
});
