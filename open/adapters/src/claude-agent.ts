import { HOOK_EVENTS, type HookCallback, type PreToolUseHookInput } from "@anthropic-ai/claude-agent-sdk";
import { ExactGate, receiptFrom } from "./gate.js";

export function claudePreToolUse(gate: ExactGate): HookCallback {
  return async (input) => {
    if (input.hook_event_name !== "PreToolUse") return { continue: true };
    const hook = input as PreToolUseHookInput;
    const toolInput = hook.tool_input && typeof hook.tool_input === "object" ? (hook.tool_input as Record<string, unknown>) : {};
    const receipt = receiptFrom(toolInput.gatepass);
    const args = { ...toolInput };
    delete args.gatepass;
    const decision = gate.run(hook.tool_name, args, receipt);
    if (!decision.ok) {
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: decision.reason,
        },
      };
    }
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
      },
    };
  };
}

export function claudeHookOptions(gate: ExactGate) {
  if (!HOOK_EVENTS.includes("PreToolUse")) throw new Error("PreToolUse missing from installed Claude Agent SDK");
  return { hooks: { PreToolUse: [{ hooks: [claudePreToolUse(gate)] }] } };
}

const gate = new ExactGate();
const options = claudeHookOptions(gate);
const hook = options.hooks.PreToolUse[0]!.hooks[0]!;
const args = { amount: "250.00", currency: "USD" };
const denied = await hook(
  { hook_event_name: "PreToolUse", tool_name: "send_wire", tool_input: args, tool_use_id: "tool-1", session_id: "s", transcript_path: "/tmp/t", cwd: "/tmp" },
  "tool-1",
  { signal: new AbortController().signal },
);
const receipt = gate.issue("send_wire", args, "rec-claude-1");
const allowed = await hook(
  {
    hook_event_name: "PreToolUse",
    tool_name: "send_wire",
    tool_input: { ...args, gatepass: { "com.usegatepass/receipt": receipt } },
    tool_use_id: "tool-2",
    session_id: "s",
    transcript_path: "/tmp/t",
    cwd: "/tmp",
  },
  "tool-2",
  { signal: new AbortController().signal },
);
process.stdout.write(`${JSON.stringify({ adapter: "claude-agent-sdk", sdk: "0.3.353", denied, allowed, forwarded: gate.calls })}\n`);
