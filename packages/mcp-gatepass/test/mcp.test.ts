import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { dispatch, frame, takeFrame } from "../src/server.js";
import { callDemoTool, createDemoSession, toolList } from "../src/session.js";

test("the stub lists the gated tools and the continuity tools", async () => {
  const names = toolList().map((tool) => tool.name);
  assert.deepEqual(names, [
    "draft_status_update",
    "send_status",
    "send_client_message",
    "consent_close",
    "close_case",
    "assign_playbook",
    "get_governance_profile",
    "search_decision_log",
    "forget_decision",
  ]);
  const listed = await dispatch({ jsonrpc: "2.0", id: 1, method: "tools/list" }, createDemoSession());
  assert.equal((listed?.result as { tools: unknown[] }).tools.length, 9);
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
  const doc = JSON.parse(draft.text.slice(draft.text.indexOf("{"))) as unknown;
  assert.equal(verifyDecisionRecord(doc).ok, true);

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
    presence: "webauthn_local",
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

test("profile assign, search, and soft forget stay in one namespace", async () => {
  const gateway = createDemoSession();
  const profile = await callDemoTool(gateway, "get_governance_profile", { agentId: "drafter-02" });
  assert.match(profile.text, /gp_ns_sample_desk/);
  assert.match(profile.text, /"seated":true/);
  const assigned = await callDemoTool(gateway, "assign_playbook", { agentId: "drafter-03", playbookId: "pb_sample_desk_ops" });
  assert.equal(assigned.isError, false);
  assert.match(assigned.text, /Profile gp_ns_sample_desk/);
  const drafted = await callDemoTool(gateway, "draft_status_update", {
    agentId: "drafter-03",
    caseRef: "ACAT-1182",
    body: "still at the prior firm",
  });
  assert.equal(drafted.isError, false);
  const listed = await callDemoTool(gateway, "search_decision_log", { agentId: "drafter-03", caseRef: "ACAT-1182" });
  const id = listed.text.split(" ")[0] ?? "";
  assert.match(id, /^dl_/);
  const forgotten = await callDemoTool(gateway, "forget_decision", { decisionId: id });
  assert.match(forgotten.text, /Audit kept/);
  const active = await callDemoTool(gateway, "search_decision_log", { agentId: "drafter-03", caseRef: "ACAT-1182" });
  assert.equal(active.text.includes(id), false);
  const audit = await callDemoTool(gateway, "search_decision_log", {
    agentId: "drafter-03",
    caseRef: "ACAT-1182",
    includeForgotten: true,
  });
  assert.match(audit.text, new RegExp(id));
  const crossed = await callDemoTool(gateway, "draft_status_update", {
    namespaceId: "ns_desk_b",
    caseRef: "ACAT-1182",
    body: "still at the prior firm",
  });
  assert.match(crossed.text, /namespace_mismatch/);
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
