import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createGateway } from "@gatepass/kit";
import { recordOutcome } from "@gatepass/mcp-gatepass/sep2848";
import { exportDecision, exportOutcome, verifyExportedDecision, verifyExportedOutcome } from "../src/export.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;
const args = { caseRef: "ACAT-1182", body: "still at the prior firm" };
const now = "2026-10-28T18:02:14.000Z";

async function recorded() {
  const gateway = createGateway({ policy, playbook, namespace: "ns_demo_bd" });
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  const result = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args,
    now,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === result.receipt?.id);
  if (!doc) throw new Error("missing decision");
  return { gateway, doc };
}

test("a Decision Record round-trips through DSSE and COSE", async () => {
  const { doc } = await recorded();
  for (const binding of ["dsse", "cose"] as const) {
    const built = exportDecision(doc, args, binding);
    const read = verifyExportedDecision(built.bytes, binding, now, args);
    assert.equal(read.ok, true, `${binding} ${read.step} ${read.message}`);
    assert.equal(read.record?.id, doc.id);
    assert.equal(read.record?.argsHash, doc.argsHash);
    const wrong = verifyExportedDecision(built.bytes, binding, now, { ...args, body: "changed" });
    assert.equal(wrong.ok, false);
    assert.match(wrong.message, /args_mismatch/);
    const later = verifyExportedDecision(built.bytes, binding, built.expiresAt, args);
    assert.equal(later.ok, false);
    assert.equal(later.step, "step 9");
  }
});

test("a SEP-2848 outcome round-trips and does not claim Case 3 executed", async () => {
  const { gateway, doc } = await recorded();
  const entry = recordOutcome(gateway, {
    id: "oc_sample01",
    taskId: "task_sample",
    contextId: "ctx_sample",
    tool: doc.tool,
    argsHash: doc.argsHash,
    disposition: "approved-executed",
    decisionRecordId: doc.id,
    invoked: true,
    at: "2026-10-28T18:02:15.000Z",
  });
  for (const binding of ["dsse", "cose"] as const) {
    const decision = exportDecision(doc, args, binding);
    const outcome = exportOutcome(entry, decision, binding);
    const read = verifyExportedOutcome(outcome, binding, decision, now);
    assert.equal(read.ok, true, `${binding} ${read.step} ${read.message}`);
    assert.equal(read.entry?.id, "oc_sample01");
    assert.equal(read.entry?.effect, "shadow");
    assert.equal(read.step, "pass");
  }
});
