import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { issueDecision, randomBytes } from "@gatepass/receipt";
import { MemoryStore } from "@gatepass/store";
import { readFileSync } from "node:fs";
import { CircuitBreaker } from "../src/circuit-breaker.js";
import { loadPolicy } from "../src/policy.js";
import { createGuard } from "../src/proxy.js";

const policy = loadPolicy(readFileSync(new URL("../policy/default.json", import.meta.url), "utf8"));

function receipt(tool: string, args: Record<string, unknown>, id: string) {
  return issueDecision({
    id,
    receiptId: `rcpt-${id}`,
    action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-wire", tool, args },
    caseRef: "WIRE-4401",
    approverId: "approver-ops",
    approverLabel: "J. Rivera",
    decision: "approve",
    at: "2026-12-11T16:20:00.000Z",
    privateKey: randomBytes(32),
    namespaceId: "gatepass",
    profileId: "mcp-approval",
    playbookId: "mcp-exact",
    playbookVersion: "2026-12-11",
    policyId: "mcp-exact",
    policyVersion: "2026-12-11",
    presence: "ed25519_local",
  });
}

async function clientFor(guard: ReturnType<typeof createGuard>) {
  const client = new Client({ name: "breaker", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (url, init) => guard.fetch(new Request(url, init)) }));
  return client;
}

test("a refusal spike trips the durable kill switch and later calls stay refused", async () => {
  const store = new MemoryStore();
  let forwarded = 0;
  const guard = createGuard({
    policy,
    store,
    breaker: new CircuitBreaker(store, { refusalLimit: 3, verifyFailureLimit: 20, windowMs: 60_000 }),
    upstream: {
      async listTools() {
        return [{ name: "get_balance", annotations: { readOnlyHint: true } }];
      },
      async callTool() {
        forwarded += 1;
        return { content: [{ type: "text", text: "ok" }] };
      },
    },
  });
  const client = await clientFor(guard);
  for (let i = 0; i < 3; i += 1) {
    const blocked = await client.callTool({ name: "get_balance", arguments: { account: "SYN-1" } });
    assert.equal(blocked.isError, true);
  }
  assert.equal(await store.getKillSwitch("global"), "halted");
  const records = await store.listKillRecords();
  assert.equal(records.at(-1)?.actor, "circuit-breaker");
  assert.equal(records.at(-1)?.reason, "refusal_spike");
  const later = await client.callTool({ name: "get_balance", arguments: { account: "SYN-1" } });
  assert.equal((later.structuredContent as { reason: string }).reason, "halted");
  assert.equal(forwarded, 0);
  await client.close();
});

test("repeated verification failures trip the breaker", async () => {
  const store = new MemoryStore();
  const guard = createGuard({
    policy,
    store,
    breaker: new CircuitBreaker(store, { refusalLimit: 50, verifyFailureLimit: 2, windowMs: 60_000 }),
    upstream: {
      async listTools() {
        return [{ name: "send_wire", annotations: { destructiveHint: true } }];
      },
      async callTool() {
        return { content: [{ type: "text", text: "sent" }] };
      },
    },
  });
  const client = await clientFor(guard);
  const args = { amount: "250.00", currency: "USD" };
  for (const id of ["rec-bad-1", "rec-bad-2"]) {
    const bad = receipt("send_wire", args, id);
    bad.signature = `${bad.signature.slice(0, -1)}${bad.signature.endsWith("a") ? "b" : "a"}`;
    const result = await client.callTool({ name: "send_wire", arguments: args, _meta: { "com.usegatepass/receipt": bad } });
    assert.equal(result.isError, true);
  }
  assert.equal(await store.getKillSwitch("global"), "halted");
  const records = await store.listKillRecords();
  assert.equal(records.at(-1)?.reason, "verify_failure_spike");
  await client.close();
});

test("a log write failure refuses the call and trips the breaker before forward", async () => {
  const store = new MemoryStore();
  let forwarded = 0;
  const guard = createGuard({
    policy: loadPolicy(JSON.stringify({
      version: "2026-12-19",
      default: "approve",
      whenDestructiveHint: "approve",
      whenReadOnlyHint: "allow",
      tools: { get_balance: "allow" },
    })),
    store,
    log: {
      append() {
        throw new Error("disk");
      },
    },
    upstream: {
      async listTools() {
        return [{ name: "get_balance", annotations: { readOnlyHint: true, destructiveHint: false } }];
      },
      async callTool() {
        forwarded += 1;
        return { content: [{ type: "text", text: "ok" }] };
      },
    },
  });
  const client = await clientFor(guard);
  const result = await client.callTool({ name: "get_balance", arguments: { account: "SYN-1" } });
  assert.equal(result.isError, true);
  assert.equal((result.structuredContent as { reason: string }).reason, "log_unwritable");
  assert.equal(forwarded, 0);
  assert.equal(await store.getKillSwitch("global"), "halted");
  const records = await store.listKillRecords();
  assert.equal(records.at(-1)?.reason, "log_write_failure");
  await client.close();
});
