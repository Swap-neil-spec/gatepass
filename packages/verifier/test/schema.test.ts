import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createGateway } from "@gatepass/kit";
import { verifyRecord } from "../src/verify.js";

const schema = JSON.parse(
  readFileSync(new URL("../../../schema/decision-record.schema.json", import.meta.url), "utf8"),
) as {
  additionalProperties: boolean;
  required: string[];
  properties: Record<string, { const?: unknown; enum?: unknown[]; pattern?: string; type?: string | string[] }>;
};

const policy = JSON.parse(readFileSync(new URL("../../kit/policy/tier.json", import.meta.url), "utf8")) as unknown;
const playbook = JSON.parse(readFileSync(new URL("../../kit/policy/playbook-tier.json", import.meta.url), "utf8")) as {
  id: string;
};

async function issued(): Promise<Record<string, unknown>> {
  const gateway = createGateway({ policy, playbook, namespace: "ns_demo_bd" });
  gateway.assignPlaybook("drafter-02", playbook.id);
  const done = await gateway.invoke({
    agentId: "drafter-02",
    agentRole: "drafter",
    tool: "send_status",
    args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
    now: "2026-10-28T18:02:14.000Z",
    decision: "approve",
    presence: "webauthn_local",
    execute: () => ({ shadow: true }),
  });
  const record = gateway.decisionDocs().find((row) => row.receiptId === done.receipt?.id);
  if (!record) throw new Error("missing record");
  return record as unknown as Record<string, unknown>;
}

test("the decision-record schema matches a record the verifier accepts", async () => {
  const record = await issued();
  const keys = Object.keys(record).sort();
  assert.deepEqual([...schema.required].sort(), keys);
  assert.deepEqual(Object.keys(schema.properties).sort(), keys);
  assert.equal(schema.additionalProperties, false);
  assert.equal(verifyRecord(record).status, "Valid");
  assert.equal(schema.properties.alg?.const, "ed25519");
  assert.deepEqual(schema.properties.result?.enum, [
    "recorded",
    "would_have_sent",
    "would_have_closed",
    "denied",
    "escalated",
    "revoked",
    "executed",
  ]);
  assert.deepEqual(schema.properties.presence?.enum, ["software", "passkey_stub", "webauthn_local", "unspecified"]);
  assert.deepEqual(schema.properties.revokeStatus?.enum, ["active", "revoked"]);
  assert.equal(schema.properties.payloadHash?.pattern, "^sha256:[0-9a-f]{64}$");
  assert.equal(schema.properties.publicKey?.pattern, "^[0-9a-f]{64}$");
  assert.equal(schema.properties.signature?.pattern, "^[0-9a-f]{128}$");
  const described = JSON.parse(
    readFileSync(new URL("../../../schema/decision-record.schema.json", import.meta.url), "utf8"),
  ) as { description: string };
  assert.match(described.description, /not RFC 8785/);
  assert.match(described.description, /ES256/);

  for (const [key, prop] of Object.entries(schema.properties)) {
    const value = record[key];
    if (prop.const !== undefined) assert.equal(value, prop.const, key);
    if (prop.enum && value !== null) assert.ok(prop.enum.includes(value), `${key} not in enum`);
    if (typeof value === "string" && prop.pattern) assert.match(value, new RegExp(prop.pattern), key);
    if (value === null) {
      const types = Array.isArray(prop.type) ? prop.type : [prop.type];
      assert.ok(types.includes("null"), key);
    }
  }
});
