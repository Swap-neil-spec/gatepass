import assert from "node:assert/strict";
import test from "node:test";
import { callWithExactApproval, RECEIPT_META, type ToolClient, type ToolResult } from "../src/hook.js";

const call = {
  name: "send_wire",
  arguments: { amount: "250.00", currency: "USD" },
  firmId: "sample-bd",
  agentId: "agent-desk",
  permitId: "permit-wire",
  caseRef: "WIRE-4401",
  idempotencyKey: "idem-1",
  approverLabel: "J. Rivera",
};

function scripted(result: ToolResult): { client: ToolClient; seen: Array<{ name: string; meta?: Record<string, unknown> }> } {
  const seen: Array<{ name: string; meta?: Record<string, unknown> }> = [];
  return {
    seen,
    client: {
      async callTool(input) {
        seen.push({ name: input.name, meta: input._meta });
        return result;
      },
    },
  };
}

test("an approved receipt is attached and the tool runs once", async () => {
  const receipt = { id: "rec-1", result: "recorded" };
  const approver = scripted({ structuredContent: { status: "approved", verdict: "Valid", receipt } });
  const tool = scripted({ content: [{ type: "text", text: "sent" }] });
  const result = await callWithExactApproval({ tool: tool.client, approver: approver.client, call });
  assert.equal(result.isError ?? false, false);
  assert.equal(approver.seen[0]?.name, "request_approval");
  assert.equal(tool.seen.length, 1);
  assert.equal(tool.seen[0]?.meta?.[RECEIPT_META], receipt);
});

test("a denial does not call the tool", async () => {
  const approver = scripted({ structuredContent: { status: "denied", verdict: "Valid" } });
  const tool = scripted({ content: [] });
  const result = await callWithExactApproval({ tool: tool.client, approver: approver.client, call });
  assert.equal(result.isError, true);
  assert.equal((result.structuredContent as { status: string }).status, "denied");
  assert.equal(tool.seen.length, 0);
});

test("duplicate keys in raw arguments are refused and the tool is not called", async () => {
  const approver = scripted({ structuredContent: { status: "approved", verdict: "Valid", receipt: {} } });
  const tool = scripted({ content: [{ type: "text", text: "sent" }] });
  await assert.rejects(
    () =>
      callWithExactApproval({
        tool: tool.client,
        approver: approver.client,
        call: { ...call, argumentsJson: '{"amount":"250.00","amount":"250.01"}' },
      }),
    /duplicate_key/,
  );
  assert.equal(tool.seen.length, 0);
  assert.equal(approver.seen.length, 0);
});

test("a read the predicate allows skips approval", async () => {
  const approver = scripted({ structuredContent: { status: "approved", verdict: "Valid", receipt: {} } });
  const tool = scripted({ content: [{ type: "text", text: "balance" }] });
  await callWithExactApproval({
    tool: tool.client,
    approver: approver.client,
    call: { ...call, name: "get_balance" },
    needsApproval: (name) => name !== "get_balance",
  });
  assert.equal(approver.seen.length, 0);
  assert.equal(tool.seen[0]?.meta, undefined);
});
