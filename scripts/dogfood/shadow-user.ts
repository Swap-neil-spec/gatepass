import { readFileSync } from "node:fs";
import { createGateway, verifyDecisionRecord } from "@gatepass/kit";

const policy = JSON.parse(readFileSync(new URL("../../packages/kit/policy/tier.json", import.meta.url), "utf8")) as unknown;
const playbook = JSON.parse(readFileSync(new URL("../../packages/kit/policy/playbook-tier.json", import.meta.url), "utf8")) as {
  id: string;
};
const now = "2026-10-28T18:02:14.000Z";
const args = { caseRef: "ACAT-1182", template: "pending_at_clearing" };

const desk = createGateway({ policy, playbook, namespace: "ns_sample_desk" });
const other = createGateway({ policy, playbook, namespace: "ns_desk_b" });
desk.assignPlaybook("drafter-02", playbook.id);
const second = desk.assignPlaybook("drafter-03", playbook.id);
if (second.profileId !== desk.profile().id) fail("second agent did not inherit the profile");

const waiting = await desk.invoke({
  agentId: "drafter-02",
  agentRole: "drafter",
  tool: "send_status",
  args,
  now,
  execute: () => fail("a challenge must not run the tool"),
});
if (waiting.status !== "challenge" || waiting.executed) fail("send without a person should challenge");

let ran = false;
const approved = await desk.invoke({
  agentId: "drafter-02",
  agentRole: "drafter",
  tool: "send_status",
  args,
  now,
  decision: "approve",
  presence: "webauthn_local",
  execute: () => {
    ran = true;
    return { shadow: true };
  },
});
if (!ran || approved.receipt?.result !== "would_have_sent") fail("approved send should record would_have_sent");
const doc = desk.decisionDocs().find((row) => row.receiptId === approved.receipt?.id);
if (!doc) fail("missing decision record");
const check = verifyDecisionRecord(doc, { args });
if (!check.ok || doc.revokeStatus !== "active" || !doc.policyVersion || !doc.playbookVersion || !doc.argsHash) {
  fail("decision record fields did not verify");
}
const tampered = verifyDecisionRecord(doc, { args: { ...args, template: "other" } });
if (tampered.ok || !tampered.errors.includes("args_mismatch")) fail("changed arguments should fail");
if (verifyDecisionRecord(doc, { namespaceId: "ns_desk_b" }).ok) fail("namespace leaked");
if (other.decisionDocs().length !== 0) fail("other desk has a record");

const denied = await desk.invoke({
  agentId: "drafter-02",
  agentRole: "drafter",
  tool: "send_status",
  args,
  now,
  decision: "deny",
  execute: () => fail("a denial must not run the tool"),
});
if (denied.executed) fail("deny executed");

const row = desk.decisions().find((entry) => entry.decisionRecordId === doc.id);
if (!row) fail("log missing the record");
desk.forgetDecision(row.id, now);
if (desk.decisions().some((entry) => entry.id === row.id)) fail("soft forget still in active recall");
if (!desk.decisionDocs().some((entry) => entry.id === doc.id)) fail("soft forget erased the signed record");

desk.revokeAgent("drafter-02", now);
const blocked = await desk.invoke({
  agentId: "drafter-02",
  agentRole: "drafter",
  tool: "send_status",
  args,
  now,
  decision: "approve",
  presence: "webauthn_local",
  execute: () => fail("revoke must block the tool"),
});
if (blocked.reason !== "agent_revoked" || blocked.executed) fail("revoke did not block");

process.stdout.write("shadow user ok\n");

function fail(message: string): never {
  throw new Error(message);
}
