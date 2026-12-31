import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { MemoryStore } from "../src/memory.js";
import { PostgresStore } from "../src/postgres.js";
import { SqliteStore } from "../src/sqlite.js";
import type { StateStore } from "../src/types.js";

async function spendOnce(store: StateStore): Promise<void> {
  assert.equal(await store.spendReceipt("sha256:aa", "rec-1"), "spent");
  assert.equal(await store.spendReceipt("sha256:aa", "rec-1"), "already_spent");
}

test("memory spend is single use", async () => {
  const store = new MemoryStore();
  await spendOnce(store);
  await store.close();
});

test("sqlite spend survives reopen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-sqlite-"));
  const path = join(dir, "state.db");
  const first = new SqliteStore(path);
  await spendOnce(first);
  await first.setKillSwitch("global", "halted", "operator", "trip");
  await first.close();
  const second = new SqliteStore(path);
  assert.equal(await second.spendReceipt("sha256:aa", "rec-1"), "already_spent");
  assert.equal(await second.getKillSwitch("tool:send_wire"), "halted");
  await second.close();
});

test("postgres spend is atomic", async () => {
  const url = process.env.GATEPASS_POSTGRES_URL ?? "postgresql://gatepass:gatepass@127.0.0.1:5432/gatepass";
  const store = new PostgresStore(url);
  const hash = `sha256:${Date.now().toString(16)}${"0".repeat(48)}`.slice(0, 71);
  assert.equal(await store.spendReceipt(hash, "rec-pg"), "spent");
  assert.equal(await store.spendReceipt(hash, "rec-pg"), "already_spent");
  await store.close();
});
