import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SqliteStore } from "@gatepass/store";
import { loadPolicy } from "../open/packages/guard/src/policy.js";
import { createGuard } from "../open/packages/guard/src/proxy.js";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { readFileSync } from "node:fs";

const dir = mkdtempSync(join(tmpdir(), "gatepass-kill-"));
const path = join(dir, "state.db");
const policy = loadPolicy(readFileSync(new URL("../open/packages/guard/policy/default.json", import.meta.url), "utf8"));

async function call(store: SqliteStore) {
  let forwarded = 0;
  const guard = createGuard({
    policy,
    store,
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
  const client = new Client({ name: "kill", version: "0.1.0" }, { versionNegotiation: { mode: { pin: "2026-07-28" } } });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1/guard"), { fetch: (target, init) => guard.fetch(new Request(target, init)) }));
  const result = await client.callTool({ name: "get_balance", arguments: { account: "SYN-1" } });
  await client.close();
  return { result, forwarded };
}

const first = new SqliteStore(path);
await first.setKillSwitch("global", "halted", "operator", "manual trip");
const blocked = await call(first);
assert.equal(blocked.result.isError, true);
assert.equal((blocked.result.structuredContent as { reason: string }).reason, "halted");
assert.equal(blocked.forwarded, 0);
await first.close();

const restarted = new SqliteStore(path);
assert.equal(await restarted.getKillSwitch("global"), "halted");
const still = await call(restarted);
assert.equal((still.result.structuredContent as { reason: string }).reason, "halted");
await restarted.setKillSwitch("global", "running", "operator", "authorized reset");
const records = await restarted.listKillRecords();
assert.equal(records.length, 2);
assert.equal(records[0]?.state, "halted");
assert.equal(records[1]?.state, "running");
await restarted.close();
process.stdout.write("killswitch ok trip persist reset records=2\n");
