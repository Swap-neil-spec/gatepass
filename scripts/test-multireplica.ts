import assert from "node:assert/strict";
import { issueDecision, randomBytes } from "@gatepass/receipt";
import { PostgresStore } from "@gatepass/store";
import { loadPolicy } from "../open/packages/guard/src/policy.js";
import { createGuard } from "../open/packages/guard/src/proxy.js";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { readFileSync } from "node:fs";

const url = process.env.GATEPASS_POSTGRES_URL ?? "postgresql://gatepass:gatepass@127.0.0.1:5432/gatepass";
const args = { amount: "250.00", currency: "USD" };
const key = randomBytes(32);
const receipt = issueDecision({
  id: `rec-multi-${Date.now()}`,
  receiptId: `rcpt-multi-${Date.now()}`,
  action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-wire", tool: "send_wire", args },
  caseRef: "WIRE-4401",
  approverId: "approver-ops",
  approverLabel: "J. Rivera",
  decision: "approve",
  at: "2026-12-11T16:20:00.000Z",
  privateKey: key,
  namespaceId: "gatepass",
  profileId: "mcp-approval",
  playbookId: "mcp-exact",
  playbookVersion: "2026-12-11",
  policyId: "mcp-exact",
  policyVersion: "2026-12-11",
  presence: "ed25519_local",
});

async function replica(store: PostgresStore) {
  let forwarded = 0;
  const guard = createGuard({
    policy: loadPolicy(readFileSync(new URL("../open/packages/guard/policy/default.json", import.meta.url), "utf8")),
    store,
    upstream: {
      async listTools() {
        return [{ name: "send_wire", annotations: { destructiveHint: true } }];
      },
      async callTool() {
        forwarded += 1;
        return { content: [{ type: "text", text: "sent" }] };
      },
    },
  });
  const client = new Client({ name: "replica", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (target, init) => guard.fetch(new Request(target, init)) }));
  return { client, forwarded: () => forwarded };
}

async function burst(): Promise<number> {
  const left = new PostgresStore(url);
  const right = new PostgresStore(url);
  const a = await replica(left);
  const b = await replica(right);
  const calls = Array.from({ length: 8 }, (_, index) =>
    (index % 2 === 0 ? a : b).client.callTool({
      name: "send_wire",
      arguments: args,
      _meta: { "com.usegatepass/receipt": receipt },
    }),
  );
  const results = await Promise.all(calls);
  const forwarded = results.filter((row) => !(row.isError ?? false)).length;
  await a.client.close();
  await b.client.close();
  await left.close();
  await right.close();
  return forwarded;
}

const first = await burst();
assert.equal(first, 1, `expected exactly one forward, got ${first}`);
const second = await burst();
assert.equal(second, 0, `restart replay forwarded ${second}`);
process.stdout.write(`multireplica ok first=${first} after_restart=${second}\n`);
