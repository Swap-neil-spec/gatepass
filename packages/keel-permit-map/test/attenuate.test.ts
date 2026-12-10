import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createGateway, type DecisionRecordDoc } from "@gatepass/kit";
import { run } from "../src/cli.js";
import { attenuate } from "../src/lineage.js";
import { bindChild, decisionToPermit, mandatePermit, withAuthority, type PermitShape } from "../src/map.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const playbook = require("@gatepass/kit/policy/playbook-tier.json") as unknown;
const NOW = "2026-10-28T18:02:14.000Z";
const MANDATE_NOW = "2026-10-29T00:00:00.000Z";

function load(name: string): PermitShape {
  return JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8")) as PermitShape;
}

function desk() {
  const gateway = createGateway({ policy, playbook, namespace: "ns_demo_bd" });
  gateway.assignPlaybook("drafter-02", "pb_sample_desk_ops");
  return gateway;
}

async function recorded(args: Record<string, unknown> = { caseRef: "ACAT-1182", body: "still at the prior firm" }): Promise<DecisionRecordDoc> {
  const gateway = desk();
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "draft_status",
    args,
    now: NOW,
    execute: () => ({ drafted: true }),
  });
  const doc = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  if (!doc) throw new Error("missing record");
  return doc;
}

function mandate(revoked = false): PermitShape {
  return mandatePermit({
    playbook,
    policyVersion: "2026-10-28",
    now: MANDATE_NOW,
    maxAmount: 25000,
    destinations: ["client_of_record", "clearing"],
    revoked,
  });
}

test("a playbook mandate and a narrower exact-arg child are attenuated", async () => {
  const parent = mandate();
  const args = { caseRef: "ACAT-1182", body: "still at the prior firm", amount: 100, destination: "clearing" };
  const doc = await recorded(args);
  const child = decisionToPermit(doc, { parent, args });
  assert.deepEqual(parent, load("playbook-mandate.json"));
  assert.deepEqual(mandate(true), load("playbook-mandate-revoked.json"));
  assert.equal(parent.decision_details.gatepass_authority_lineage.authority_hash, load("playbook-mandate-revoked.json").decision_details.gatepass_authority_lineage.authority_hash);
  const verdict = attenuate(JSON.parse(JSON.stringify(child)), JSON.parse(JSON.stringify(parent)));
  assert.equal(verdict.attenuated, true);
  assert.deepEqual(verdict.errors, []);
  assert.equal(verdict.profile, "draft-munoz-scitt-permit-profile-01");
  assert.equal(verdict.comparator_profile, "gatepass.playbook-exact-arg.v1");
  assert.equal(verdict.signed_or_chain_committed, false);
  assert.equal(verdict.experimental, true);
  assert.equal(verdict.cose, false);
  assert.equal(verdict.scitt, false);
  assert.equal(child.decision_details.gatepass_authority_lineage.authority_representation.max_amount, 100);
  assert.deepEqual(child.decision_details.gatepass_authority_lineage.authority_representation.destinations, ["clearing"]);
  assert.equal(child.decision_details.gatepass_authority_lineage.authority_representation.use, "once");
  assert.equal(child.decision_details.gatepass_authority_lineage.parent_permit_id, parent.id);
});

test("a child that widens tool, amount, or destination is not attenuated", async () => {
  const parent = load("playbook-mandate.json");
  const doc = await recorded();
  const child = decisionToPermit(doc, { parent });
  assert.deepEqual(child, load("child-exact.json"));
  const tool = load("child-tool-wider.json");
  const amount = load("child-amount-wider.json");
  const destination = load("child-destination-wider.json");
  assert.deepEqual(withAuthority(child, { tools: ["refund_order"] }), tool);
  assert.deepEqual(withAuthority(child, { max_amount: 25001 }), amount);
  assert.deepEqual(withAuthority(child, { destinations: ["external_wire"] }), destination);
  assert.deepEqual(attenuate(tool, parent).errors, ["tool_wider"]);
  assert.deepEqual(attenuate(amount, parent).errors, ["amount_wider"]);
  assert.deepEqual(attenuate(destination, parent).errors, ["destination_wider"]);
  assert.equal(attenuate(tool, parent).attenuated, false);
  assert.equal(attenuate(amount, parent).attenuated, false);
  assert.equal(attenuate(destination, parent).attenuated, false);

  const gateway = desk();
  const hit = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "refund_order",
    args: { caseRef: "ACAT-1182", amount: 1 },
    now: NOW,
  });
  const denied = gateway.decisionDocs().find((row) => row.receiptId === hit.receipt?.id);
  assert.ok(denied);
  const widened = decisionToPermit(denied, { parent, args: { caseRef: "ACAT-1182", amount: 1 } });
  assert.deepEqual(attenuate(widened, parent).errors, ["child_not_allow", "tool_wider"]);

  const over = { caseRef: "ACAT-1182", body: "still at the prior firm", amount: 25001, destination: "external_wire" };
  const overDoc = await recorded(over);
  const overChild = decisionToPermit(overDoc, { parent, args: over });
  assert.deepEqual(attenuate(overChild, parent).errors, ["amount_wider", "destination_wider"]);
});

test("a revoked parent mandate is not attenuated", async () => {
  const parent = load("playbook-mandate.json");
  const revoked = load("playbook-mandate-revoked.json");
  const child = load("child-exact.json");
  assert.equal(attenuate(child, parent).attenuated, true);
  const verdict = attenuate(child, revoked);
  assert.equal(verdict.attenuated, false);
  assert.deepEqual(verdict.errors, ["parent_revoked"]);
  assert.equal(verdict.signed_or_chain_committed, false);
});

test("a broken parent link, a foreign comparator, and a wider use are not attenuated", async () => {
  const parent = load("playbook-mandate.json");
  const child = load("child-exact.json");
  const appendix = JSON.parse(readFileSync(new URL("../fixtures/draft-appendix-a1.json", import.meta.url), "utf8")) as unknown;
  assert.deepEqual(attenuate(appendix, parent).errors, ["evidence_insufficient"]);
  const unlinked = decisionToPermit(await recorded());
  assert.ok(attenuate(unlinked, parent).errors.includes("parent_binding"));

  const foreign = structuredClone(child);
  foreign.decision_details.gatepass_authority_lineage.comparator_profile = "other.comparator";
  assert.ok(attenuate(foreign, parent).errors.includes("comparator_mismatch"));

  const onceParent = withAuthority(parent, {
    use: "once",
    tools: ["draft_status"],
    max_amount: null,
    destinations: [],
    binding_request_hash: child.binding_request_hash,
  });
  const otherHash = "ab".repeat(32);
  const rebound = bindChild(withAuthority(child, { binding_request_hash: otherHash }), onceParent);
  assert.deepEqual(attenuate(rebound, onceParent).errors, ["binding_wider"]);
  const standing = bindChild(withAuthority(child, { use: "mandate", binding_request_hash: null }), onceParent);
  assert.deepEqual(attenuate(standing, onceParent).errors, ["use_wider", "binding_wider"]);
});

test("the CLI maps a child under a mandate and reports attenuation", async () => {
  const parent = load("playbook-mandate.json");
  const child = load("child-exact.json");
  const dir = mkdtempSync(join(tmpdir(), "gatepass-keel-lineage-"));
  const parentPath = join(dir, "mandate.json");
  const childPath = join(dir, "child.json");
  writeFileSync(parentPath, JSON.stringify(parent));
  writeFileSync(childPath, JSON.stringify(child));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  let code = 1;
  try {
    code = run(["attenuate", childPath, "--parent", parentPath]);
  } finally {
    process.stdout.write = write;
  }
  assert.equal(code, 0);
  assert.equal(
    lines.join(""),
    [
      "Experimental map to draft-munoz-scitt-permit-profile-01. Not an RFC.",
      "Experimental independent comparator for draft-hulea-wimse-agent-mandate-01, draft-nelson-agent-delegation-receipts-11, and draft-hamr-oauth-agent-delegation-04 semantics.",
      "gatepass.playbook-exact-arg.v1 attenuated true.",
      "gatepass.local.hulea-wimse-agent-mandate-01 attenuated false. depth_exceeded not_attenuated local.constraint_missing",
      "gatepass.local.nelson-agent-delegation-receipts-11 attenuated true.",
      "gatepass.local.hamr-oauth-agent-delegation-04 attenuated true.",
      "",
    ].join("\n"),
  );

  lines.length = 0;
  const revokedPath = join(dir, "revoked.json");
  writeFileSync(revokedPath, JSON.stringify(load("playbook-mandate-revoked.json")));
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    code = run(["attenuate", childPath, "--parent", revokedPath]);
  } finally {
    process.stdout.write = write;
  }
  assert.equal(code, 0);
  assert.match(lines.join(""), /gatepass\.playbook-exact-arg\.v1 attenuated false\. parent_revoked\n/);
  assert.match(
    lines.join(""),
    /gatepass\.local\.hulea-wimse-agent-mandate-01 attenuated false\. depth_exceeded not_attenuated local\.constraint_missing revoked\n/,
  );
  assert.match(lines.join(""), /gatepass\.local\.nelson-agent-delegation-receipts-11 attenuated false\. ANCESTOR_REVOKED\n/);
});
