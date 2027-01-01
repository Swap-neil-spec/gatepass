import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { issueDecision, randomBytes } from "@gatepass/receipt";
import * as z from "zod";
import { loadPolicy } from "../src/policy.js";
import { createGuard, mcpUpstream, type UpstreamTool } from "../src/proxy.js";

const args = { amount: "250.00", currency: "USD" };
const action = {
  firmId: "sample-bd",
  agentId: "agent-desk",
  permitId: "permit-wire",
  tool: "send_wire",
  args,
};

function receiptFor(tool: string, callArgs: Record<string, unknown>, decision: "approve" | "deny" = "approve") {
  return issueDecision({
    id: `rec-${tool}-${decision}`,
    receiptId: `rcpt-${tool}-${decision}`,
    action: { ...action, tool, args: callArgs },
    caseRef: "WIRE-4401",
    approverId: "approver-ops",
    approverLabel: "J. Rivera",
    decision,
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

function policyText(): string {
  return readFileSync(new URL("../policy/default.json", import.meta.url), "utf8");
}

test("a broken policy does not load", () => {
  assert.throws(() => loadPolicy("{"), /policy_json/);
  assert.throws(() => loadPolicy(JSON.stringify({ version: "2026-12-11", default: "allow" })), /policy_default/);
  const policy = loadPolicy(policyText());
  assert.equal(policy.default, "approve");
});

test("duplicate keys in the policy file are refused", () => {
  assert.throws(
    () => loadPolicy('{"version":"2026-12-11","default":"approve","default":"approve","whenDestructiveHint":"approve","whenReadOnlyHint":"approve","tools":{}}'),
    /policy_duplicate_key/,
  );
});

test("duplicate keys on a Guard request are refused and the tool is not called", async () => {
  const calls: string[] = [];
  const guard = createGuard({
    policy: loadPolicy(policyText()),
    upstream: {
      async listTools() {
        return [{ name: "send_wire", annotations: { destructiveHint: true } }];
      },
      async callTool(name) {
        calls.push(name);
        return { content: [{ type: "text", text: name }] };
      },
    },
  });
  const body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"send_wire","arguments":{"amount":"250.00","amount":"250.01"}}}';
  const response = await guard.fetch(new Request("http://127.0.0.1/guard", { method: "POST", headers: { "content-type": "application/json" }, body }));
  assert.equal(response.status, 400);
  const parsed = (await response.json()) as { error: string };
  assert.equal(parsed.error, "duplicate_key");
  assert.deepEqual(calls, []);
});

test("destructive calls fail closed until the exact receipt is present", async () => {
  const calls: string[] = [];
  const upstreamTools: UpstreamTool[] = [
    {
      name: "get_balance",
      title: "Get balance",
      inputSchema: { type: "object", properties: { account: { type: "string" } } },
      annotations: { title: "Get balance", readOnlyHint: true, destructiveHint: false },
    },
    {
      name: "send_wire",
      title: "Send wire",
      inputSchema: { type: "object", properties: { amount: { type: "string" }, currency: { type: "string" } }, required: ["amount", "currency"] },
      annotations: { title: "Send wire", readOnlyHint: false, destructiveHint: true },
    },
    { name: "archive_case", title: "Archive case" },
  ];
  const guard = createGuard({
    policy: loadPolicy(policyText()),
    upstream: {
      async listTools() {
        return upstreamTools;
      },
      async callTool(name) {
        calls.push(name);
        return { content: [{ type: "text", text: name }] };
      },
    },
  });
  const client = new Client(
    { name: "guard-test", version: "0.1.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (url, init) => guard.fetch(new Request(url, init)) }));

  const balance = await client.callTool({ name: "get_balance", arguments: { account: "SYN-1" } });
  assert.equal(balance.isError, true);
  assert.equal((balance.structuredContent as { reason: string }).reason, "receipt_required");
  assert.deepEqual(calls, []);

  const blocked = await client.callTool({ name: "send_wire", arguments: args });
  assert.equal(blocked.isError, true);
  assert.equal((blocked.structuredContent as { reason: string }).reason, "receipt_required");
  assert.deepEqual(calls, []);

  const unnamed = await client.callTool({ name: "archive_case", arguments: {} });
  assert.equal(unnamed.isError, true);
  assert.deepEqual(calls, []);

  const good = receiptFor("send_wire", args);
  const approved = await client.callTool({
    name: "send_wire",
    arguments: { currency: "USD", amount: "250.00" },
    _meta: { "com.usegatepass/receipt": good },
  });
  assert.equal(approved.isError ?? false, false);
  assert.deepEqual(calls, ["send_wire"]);

  const replay = await client.callTool({
    name: "send_wire",
    arguments: args,
    _meta: { "com.usegatepass/receipt": good },
  });
  assert.equal((replay.structuredContent as { reason: string }).reason, "replay");
  assert.deepEqual(calls, ["send_wire"]);

  const drifted = await client.callTool({
    name: "send_wire",
    arguments: { amount: "250.01", currency: "USD" },
    _meta: { "com.usegatepass/receipt": receiptFor("send_wire", args) },
  });
  assert.equal(drifted.isError, true);
  assert.equal(calls.length, 1);

  const denied = await client.callTool({
    name: "send_wire",
    arguments: args,
    _meta: { "com.usegatepass/receipt": receiptFor("send_wire", args, "deny") },
  });
  assert.equal((denied.structuredContent as { reason: string }).reason, "not_approved");
  assert.equal(calls.length, 1);
  const extra = await client.callTool({
    name: "send_wire",
    arguments: { ...args, note: "not in the receipt" },
    _meta: { "com.usegatepass/receipt": receiptFor("send_wire", args) },
  });
  assert.equal(extra.isError, true);
  assert.equal(calls.length, 1);
  await client.close();
});

test("a readOnlyHint does not bypass, and a named allow does not cover a destructive hint", async () => {
  const calls: string[] = [];
  const tools: UpstreamTool[] = [
    { name: "get_balance", annotations: { readOnlyHint: true, destructiveHint: false } },
    { name: "send_wire", annotations: { readOnlyHint: true, destructiveHint: true } },
  ];
  const policy = loadPolicy(JSON.stringify({
    version: "2026-12-11",
    default: "approve",
    whenDestructiveHint: "approve",
    whenReadOnlyHint: "allow",
    tools: { get_balance: "allow", send_wire: "allow" },
  }));
  const guard = createGuard({
    policy,
    upstream: {
      async listTools() {
        return tools;
      },
      async callTool(name) {
        calls.push(name);
        return { content: [{ type: "text", text: name }] };
      },
    },
  });
  const client = new Client({ name: "guard-hints", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (url, init) => guard.fetch(new Request(url, init)) }));
  const balance = await client.callTool({ name: "get_balance", arguments: { account: "SYN-1" } });
  assert.equal(balance.isError ?? false, false);
  const wire = await client.callTool({ name: "send_wire", arguments: { amount: "250.00", currency: "USD" } });
  assert.equal(wire.isError, true);
  assert.deepEqual(calls, ["get_balance"]);
  await client.close();
});

test("an upstream that cannot be listed does not forward", async () => {
  const guard = createGuard({
    policy: loadPolicy(policyText()),
    upstream: {
      async listTools() {
        throw new Error("down");
      },
      async callTool() {
        throw new Error("should not run");
      },
    },
  });
  const client = new Client({ name: "guard-down", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await assert.rejects(
    client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (url, init) => guard.fetch(new Request(url, init)) })),
  );
});

test("Guard proxies a live upstream and still blocks the destructive tool", async () => {
  let sent = 0;
  const upstream = createMcpHandler(() => {
    const server = new McpServer({ name: "wires", version: "0.1.0" });
    server.registerTool(
      "send_wire",
      {
        title: "Send wire",
        inputSchema: z.object({ amount: z.string(), currency: z.string() }),
        annotations: { title: "Send wire", readOnlyHint: false, destructiveHint: true },
      },
      async () => {
        sent += 1;
        return { content: [{ type: "text" as const, text: "sent" }] };
      },
    );
    return server;
  });
  const guard = createGuard({
    policy: loadPolicy(policyText()),
    upstream: mcpUpstream((url, init) => upstream.fetch(new Request(url, init))),
  });
  const client = new Client({ name: "guard-live", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (url, init) => guard.fetch(new Request(url, init)) }));
  const blocked = await client.callTool({ name: "send_wire", arguments: args });
  assert.equal(blocked.isError, true);
  assert.equal(sent, 0);
  const approved = await client.callTool({
    name: "send_wire",
    arguments: args,
    _meta: { "com.usegatepass/receipt": receiptFor("send_wire", args) },
  });
  assert.equal(approved.isError ?? false, false);
  assert.equal(sent, 1);
  await client.close();
});

test("a replayed Decision Record is refused and the refusal is visible in the output", async () => {
  const calls: string[] = [];
  const guard = createGuard({
    policy: loadPolicy(policyText()),
    upstream: {
      async listTools() {
        return [{ name: "send_wire", annotations: { readOnlyHint: false, destructiveHint: true } }];
      },
      async callTool(name) {
        calls.push(name);
        return { content: [{ type: "text", text: name }] };
      },
    },
  });
  const client = new Client(
    { name: "guard-replay", version: "0.1.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } } },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), {
      fetch: (url, init) => guard.fetch(new Request(url, init)),
    }),
  );

  const record = receiptFor("send_wire", args);
  const first = await client.callTool({
    name: "send_wire",
    arguments: args,
    _meta: { "com.usegatepass/receipt": record },
  });
  assert.equal(first.isError ?? false, false);
  assert.deepEqual(calls, ["send_wire"]);

  const replay = await client.callTool({
    name: "send_wire",
    arguments: args,
    _meta: { "com.usegatepass/receipt": record },
  });
  assert.equal(replay.isError, true);
  assert.deepEqual(replay.structuredContent, { status: "blocked", reason: "replay" });
  const content = replay.content as Array<{ type: string; text?: string }>;
  assert.equal(content[0]?.type, "text");
  assert.match(content[0]?.text ?? "", /replay/i);
  assert.ok(content[0]?.text?.includes("The tool was not called."));
  assert.deepEqual(calls, ["send_wire"]);
  await client.close();
});
