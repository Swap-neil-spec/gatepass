import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { actionHash } from "../src/approve.js";
import { createGateway, wrapTool } from "../src/gateway.js";
import { loadPlaybook } from "../src/playbook.js";
import { verifyPayload } from "../src/receipt.js";
import { NOW, loadPolicy } from "./helpers.js";

const playbookJson = JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")) as unknown;

function desk() {
  return createGateway({ policy: loadPolicy(), playbook: playbookJson });
}

const send = {
  name: "send_status",
  argsSchema: { required: ["caseRef", "template"], types: { caseRef: "string" as const, template: "string" as const } },
  risk: "high" as const,
  policyId: "tier-sample-v1",
};

test("a tool call without a playbook assignment does not run", async () => {
  const gateway = desk();
  const tool = wrapTool(send, gateway);
  let ran = false;
  const result = await tool.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => {
      ran = true;
      return { sent: true };
    },
  });
  assert.equal(result.status, "denied");
  assert.equal(result.reason, "playbook_required");
  assert.equal(result.executed, false);
  assert.equal(ran, false);
  assert.equal(result.receipt, null);
});

test("an approval is bound to the exact arguments and the receipt verifies", async () => {
  const gateway = desk();
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  const tool = wrapTool(send, gateway);
  const args = { caseRef: "ACAT-1182", template: "pending_at_clearing" };
  let seen: unknown = null;
  const result = await tool.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    args,
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: (value) => {
      seen = value;
      return { queued: true };
    },
  });
  assert.equal(result.status, "done");
  assert.equal(result.executed, true);
  assert.deepEqual(seen, args);
  assert.equal(result.receipt?.result, "would_have_sent");
  assert.equal(verifyPayload(result.receipt).tone, "verified");
  assert.equal(
    result.receipt?.actionHash,
    actionHash({
      firmId: "firm_sample_desk",
      agentId: "drafter-02",
      permitId: "pm_drafter_02",
      tool: "send_status",
      args,
    }),
  );
  const changed = await tool.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    args: { caseRef: "ACAT-1182", template: "different_draft" },
    now: NOW,
    execute: () => ({ queued: true }),
  });
  assert.equal(changed.status, "challenge");
  assert.equal(changed.executed, false);
  assert.notEqual(changed.actionHash, result.receipt?.actionHash);
});

test("a second agent reuses the same playbook", async () => {
  const gateway = desk();
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  const again = gateway.assignPlaybook("drafter-03", "pb_sample_desk_ops");
  assert.equal(again.playbookName, "Sample desk ops");
  const tool = wrapTool(
    {
      name: "draft_status",
      argsSchema: { required: ["caseRef", "body"], types: { caseRef: "string", body: "string" } },
      risk: "low",
      policyId: "tier-sample-v1",
    },
    gateway,
  );
  const first = await tool.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const second = await tool.invoke({
    agentId: "drafter-03",
    agentRole: "drafter",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  assert.equal(first.status, "done");
  assert.equal(second.status, "done");
  assert.equal(first.playbookId, "pb_sample_desk_ops");
  assert.equal(second.playbookId, "pb_sample_desk_ops");
  assert.equal(first.receipt?.permitId, "pm_drafter_02");
  assert.equal(second.receipt?.permitId, "pm_drafter_03");
  const exported = JSON.parse(gateway.exportJson()) as { playbookId: string; entries: Array<{ agentId: string; receiptId: string | null }> };
  const agents = exported.entries.filter((row) => row.agentId === "drafter-03");
  assert.ok(agents.some((row) => row.receiptId?.startsWith("rc_gw_")));
  assert.match(gateway.exportCsv(), /drafter-03,pb_sample_desk_ops,draft_status/);
});

test("revoke stops later tool calls", async () => {
  const gateway = desk();
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  const tool = wrapTool(send, gateway);
  const args = { caseRef: "ACAT-1182", template: "pending_at_clearing" };
  let ran = 0;
  const ok = await tool.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    args,
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => {
      ran += 1;
      return { queued: true };
    },
  });
  assert.equal(ok.executed, true);
  gateway.revokeAgent("drafter-02", NOW);
  const blocked = await tool.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    args,
    now: NOW,
    decision: "approve",
    presence: "webauthn_local",
    execute: () => {
      ran += 1;
      return { queued: true };
    },
  });
  assert.equal(blocked.status, "denied");
  assert.equal(blocked.reason, "agent_revoked");
  assert.equal(blocked.executed, false);
  assert.equal(blocked.receipt?.result, "denied");
  assert.equal(ran, 1);
  const revokeRow = gateway.decisions().find((row) => row.tool === "revoke");
  assert.equal(revokeRow?.playbookId, "pb_sample_desk_ops");
  assert.ok(revokeRow?.receiptId);
});

test("unattended mode does not run a tool that needs a person", async () => {
  const gateway = desk();
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  let ran = false;
  const result = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
    now: NOW,
    unattended: true,
    execute: () => {
      ran = true;
    },
  });
  assert.equal(result.status, "denied");
  assert.equal(result.reason, "unattended_denied");
  assert.equal(ran, false);
  assert.equal(result.receipt?.result, "denied");
});

test("a high-risk tool cannot be scoped to always", () => {
  const broken = structuredClone(playbookJson) as { tools: Array<{ name: string; scope: string }> };
  const tool = broken.tools.find((item) => item.name === "send_status");
  assert.ok(tool);
  tool.scope = "always";
  assert.throws(() => loadPlaybook(broken), /playbook_invalid/);
});
