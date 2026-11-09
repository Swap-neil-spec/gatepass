import assert from "node:assert/strict";
import { test } from "node:test";
import { onRequest, type WaitlistEnv } from "../functions/api/waitlist.js";

function post(env: WaitlistEnv, body: unknown, ip = "203.0.113.20"): Promise<Response> {
  return onRequest({
    request: new Request("https://signup.example/api/waitlist", {
      method: "POST",
      headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    env,
  });
}

test("the pages function keeps an address in KV and does not write it twice", async () => {
  const saved = new Map<string, string>();
  const kv = {
    async get(key: string) {
      return saved.get(key) ?? null;
    },
    async put(key: string, value: string) {
      saved.set(key, value);
    },
  };
  const env = { WAITLIST: kv };
  const first = await post(env, { email: "Ada@Firm.example", role: "ops", company: "North Desk" });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, retention: "kept", product: "gatepass", confirm: "in_app" });
  const second = await post(env, { email: "ada@firm.example", role: "builder" });
  assert.equal(second.status, 200);
  assert.equal((await second.json()).retention, "kept");
  assert.equal(saved.size, 1);
  const row = JSON.parse(saved.get("gatepass:ada@firm.example") ?? "null") as { email: string; company: string };
  assert.equal(row.email, "ada@firm.example");
  assert.equal(row.company, "North Desk");
});

test("KV keeps the same address on two products and rejects a bad email", async () => {
  const saved = new Map<string, string>();
  const kv = {
    async get(key: string) {
      return saved.get(key) ?? null;
    },
    async put(key: string, value: string) {
      saved.set(key, value);
    },
  };
  const env = { WAITLIST: kv };
  const mars = await post(env, { email: "ops@firm.example", product: "mars", role: "builder" }, "203.0.113.21");
  const gate = await post(env, { email: "ops@firm.example", product: "gatepass" }, "203.0.113.22");
  const again = await post(env, { email: "ops@firm.example", product: "mars" }, "203.0.113.23");
  const bad = await post(env, { email: "nope" }, "203.0.113.24");
  const other = await post(env, { email: "other@firm.example", product: "orgviz" }, "203.0.113.25");
  assert.equal((await mars.json()).product, "mars");
  assert.equal((await gate.json()).product, "gatepass");
  assert.equal(again.status, 200);
  assert.equal(saved.size, 3);
  assert.equal(bad.status, 400);
  assert.equal((await other.json()).product, "gatepass");
});

test("a missing KV binding does not claim the address was kept", async () => {
  const missing = await post({}, { email: "ops@firm.example" }, "203.0.113.30");
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).error, "Waitlist storage is not configured. The address was not kept.");
  const get = await onRequest({
    request: new Request("https://signup.example/api/waitlist", { method: "GET" }),
    env: {},
  });
  assert.equal(get.status, 405);
});

test("demo mode on the apex answers sample and does not need KV", async () => {
  const first = await post({ WAITLIST_STORE: "demo" }, { email: "Ada@Firm.example" }, "203.0.113.40");
  const second = await post({ WAITLIST_STORE: "demo" }, { email: "ada@firm.example" }, "203.0.113.41");
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, retention: "sample", product: "gatepass", confirm: "in_app" });
  assert.equal(second.status, 200);
  assert.equal((await second.json()).retention, "sample");
});

test("one address is limited to five posts a minute", async () => {
  const saved = new Map<string, string>();
  const env = {
    WAITLIST: {
      async get(key: string) {
        return saved.get(key) ?? null;
      },
      async put(key: string, value: string) {
        saved.set(key, value);
      },
    },
  };
  const ip = "203.0.113.50";
  for (let i = 0; i < 5; i += 1) {
    const result = await post(env, { email: `person-${i}@firm.example` }, ip);
    assert.equal(result.status, 200);
  }
  const blocked = await post(env, { email: "person-6@firm.example" }, ip);
  assert.equal(blocked.status, 429);
});
