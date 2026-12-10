import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createControlPlane, createGateway } from "../src/gateway.js";
import { loadProfile } from "../src/continuity.js";
import { NOW, loadPolicy } from "./helpers.js";

const playbookJson = JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")) as {
  id: string;
  approverIds: string[];
};

function desk(namespace: unknown = "ns_sample_desk") {
  return createGateway({ policy: loadPolicy(), playbook: playbookJson, namespace });
}

test("a second agent inherits the standing profile and the same policy", async () => {
  const gateway = desk();
  const first = gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  const second = gateway.assignPlaybook("drafter-03", "pb_sample_desk_ops");
  assert.equal(first.profileId, second.profileId);
  assert.equal(first.namespaceId, "ns_sample_desk");
  assert.equal(gateway.profile().playbookId, "pb_sample_desk_ops");
  assert.deepEqual(gateway.profile().approverIds, playbookJson.approverIds);
  const prior = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const again = await gateway.invoke({
    agentId: "drafter-03",
    agentRole: "drafter",
    tool: "draft_status",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  assert.equal(prior.status, "done");
  assert.equal(again.status, "done");
  const active = gateway.searchDecisions({ caseRef: "ACAT-1182" });
  assert.equal(active.length, 2);
  assert.equal(new Set(active.map((row) => row.namespaceId)).size, 1);
  assert.equal(new Set(active.map((row) => row.profileId)).size, 1);
  const waiting = await gateway.invoke({
    agentId: "drafter-03",
    agentRole: "drafter",
    tool: "send_status",
    args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
    now: NOW,
    execute: () => ({ sent: true }),
  });
  assert.equal(waiting.status, "challenge");
  assert.equal(waiting.executed, false);
});

test("one desk cannot read another desk's log", async () => {
  const plane = createControlPlane();
  const deskA = plane.open({
    namespace: { id: "ns_desk_a", label: "Desk A" },
    policy: loadPolicy(),
    playbook: playbookJson,
  });
  const deskB = plane.open({
    namespace: { id: "ns_desk_b", label: "Desk B" },
    policy: loadPolicy(),
    playbook: playbookJson,
  });
  deskA.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  let ran = false;
  await deskA.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => {
      ran = true;
    },
  });
  assert.equal(ran, true);
  assert.equal(deskB.decisions({ recall: "audit" }).length, 0);
  assert.equal(deskB.searchDecisions({ caseRef: "ACAT-1182", recall: "audit" }).length, 0);
  assert.equal(plane.get("ns_desk_a")?.namespace().id, "ns_desk_a");
  assert.deepEqual(plane.ids().sort(), ["ns_desk_a", "ns_desk_b"]);
  const crossed = await deskA.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    namespaceId: "ns_desk_b",
    tool: "draft_status",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => {
      ran = false;
    },
  });
  assert.equal(crossed.status, "denied");
  assert.equal(crossed.reason, "namespace_mismatch");
  assert.equal(ran, true);
  assert.equal(deskB.decisions({ recall: "audit" }).length, 0);
});

test("soft forget leaves the audit row and drops active recall", async () => {
  const gateway = desk();
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args: { caseRef: "ACAT-1182", body: "still at the prior firm" },
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const row = gateway.decisions().find((entry) => entry.receiptId === done.receipt?.id);
  assert.ok(row);
  const forgotten = gateway.forgetDecision(row.id, NOW);
  assert.equal(forgotten.forgottenAt, NOW);
  assert.equal(gateway.forgetDecision(row.id, NOW).forgottenAt, NOW);
  assert.equal(gateway.decisions().some((entry) => entry.id === row.id), false);
  const audit = gateway.decisions({ recall: "audit" });
  assert.equal(audit.find((entry) => entry.id === row.id)?.forgottenAt, NOW);
  assert.ok(audit.some((entry) => entry.tool === "forget_decision" && entry.receiptId === row.receiptId));
  assert.match(gateway.exportJson(), new RegExp(row.id));
  const superseded = gateway.supersedeDecision(
    audit.find((entry) => entry.tool === "forget_decision")?.id ?? "",
    NOW,
  );
  assert.equal(superseded.supersededAt, NOW);
  assert.equal(gateway.decisions().some((entry) => entry.id === superseded.id), false);
  assert.equal(gateway.decisions({ recall: "audit" }).some((entry) => entry.id === superseded.id), true);
});

test("a profile cannot drop the playbook approver or mark high risk as always", () => {
  const namespace = { id: "ns_sample_desk", label: "Sample desk" };
  const playbook = JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")) as unknown;
  const loaded = createGateway({ policy: loadPolicy(), playbook, namespace }).profile();
  assert.throws(
    () =>
      loadProfile(
        { ...loaded, approverIds: ["someone_else"] },
        namespace,
        JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")),
      ),
    /profile_invalid/,
  );
  assert.throws(
    () =>
      loadProfile(
        { ...loaded, risks: { low: "standing", high: "always" } },
        namespace,
        JSON.parse(readFileSync(new URL("../policy/playbook-tier.json", import.meta.url), "utf8")),
      ),
    /profile_invalid/,
  );
});
