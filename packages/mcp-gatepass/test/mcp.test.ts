import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatch, frame, takeFrame } from "../src/server.js";
import { callDemoTool, createDemoSession, toolList } from "../src/session.js";

test("the stub lists two gated tools", async () => {
  const names = toolList().map((tool) => tool.name);
  assert.deepEqual(names, ["draft_status_update", "close_case"]);
  const listed = await dispatch({ jsonrpc: "2.0", id: 1, method: "tools/list" }, createDemoSession());
  assert.equal((listed?.result as { tools: unknown[] }).tools.length, 2);
});

test("a draft is recorded and a close waits for a person", async () => {
  const gateway = createDemoSession();
  const draft = await callDemoTool(gateway, "draft_status_update", {
    caseRef: "ACAT-1182",
    body: "still at the prior firm",
  });
  assert.equal(draft.isError, false);
  assert.match(draft.text, /recorded/);
  assert.match(draft.text, /rc_gw_/);

  const waiting = await callDemoTool(gateway, "close_case", {
    caseRef: "ACAT-1182",
    clearingConfirmed: true,
  });
  assert.equal(waiting.isError, false);
  assert.match(waiting.text, /Needs a person/);

  const closed = await callDemoTool(gateway, "close_case", {
    caseRef: "ACAT-1182",
    clearingConfirmed: true,
    gatepassDecision: "approve",
  });
  assert.equal(closed.isError, false);
  assert.match(closed.text, /would_have_closed/);
});

test("an unassigned agent and a revoked agent do not run the tool", async () => {
  const gateway = createDemoSession();
  const missing = await callDemoTool(gateway, "draft_status_update", {
    agentId: "drafter-03",
    caseRef: "ACAT-1182",
    body: "still at the prior firm",
  });
  assert.equal(missing.isError, true);
  assert.match(missing.text, /playbook_required/);

  gateway.revokeAgent("drafter-02", "2026-10-28T18:02:14.000Z");
  const revoked = await callDemoTool(gateway, "close_case", {
    caseRef: "ACAT-1182",
    clearingConfirmed: true,
    gatepassDecision: "approve",
  });
  assert.equal(revoked.isError, true);
  assert.match(revoked.text, /agent_revoked/);
});

test("tools/call and a content-length frame round trip", async () => {
  const gateway = createDemoSession();
  const response = await dispatch(
    {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "draft_status_update", arguments: { caseRef: "ACAT-1182", body: "still at the prior firm" } },
    },
    gateway,
  );
  assert.equal(response?.id, 7);
  const text = (response?.result as { content: Array<{ text: string }> }).content[0]?.text ?? "";
  assert.match(text, /Receipt rc_gw_/);
  const packed = frame({ jsonrpc: "2.0", id: 1, method: "initialize" });
  const taken = takeFrame(Buffer.from(packed));
  assert.equal((taken?.message as { method: string }).method, "initialize");
  assert.equal(taken?.rest.length, 0);
});
