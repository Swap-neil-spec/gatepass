import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { readFileSync as readSource } from "node:fs";
import { isEmail, normalizeRole } from "../src/email.js";
import { normalizeActionsPerDay, normalizeProduct, waitlistSlot } from "../src/qualify.js";
import { queueWaitlistConfirm } from "../server/confirm.js";
import { handler } from "../netlify/functions/waitlist.js";
import { handleWaitlist, originAllowed } from "../server/handle.js";
import { allowKv } from "../server/rate-limit.js";
import { addSignup, allowRequest, netlifyFunctionEnv, rememberBlob, retentionMode } from "../server/store.js";

test("email check accepts a normal address and rejects blanks", () => {
  assert.equal(isEmail("ada@firm.com"), true);
  assert.equal(isEmail("not-an-email"), false);
  assert.equal(isEmail("a@b.c"), false);
  assert.equal(normalizeRole("builder"), "builder");
  assert.equal(normalizeRole("ops"), "ops");
  assert.equal(normalizeRole("compliance"), "compliance");
  assert.equal(normalizeRole("security"), "compliance");
  assert.equal(normalizeRole("finance"), "finance");
  assert.equal(normalizeRole("other"), "other");
  assert.equal(normalizeRole("investor"), null);
});

test("the same address is stored once", () => {
  const file = join(mkdtempSync(join(tmpdir(), "gatepass-waitlist-")), "list.jsonl");
  assert.equal(
    addSignup(file, "Ada@Firm.com", "finance", "2026-10-29T02:00:00.000Z", {
      company: "  North Desk  ",
      useCase: "Receipts for agent sends",
    }),
    "added",
  );
  const row = JSON.parse(readFileSync(file, "utf8")) as { email: string; role: string; company: string; useCase: string };
  assert.equal(row.email, "ada@firm.com");
  assert.equal(row.role, "finance");
  assert.equal(row.company, "North Desk");
  assert.equal(row.useCase, "Receipts for agent sends");
  assert.equal(addSignup(file, "ada@firm.com", "builder", "2026-10-29T02:01:00.000Z"), "duplicate");
  assert.equal(addSignup(file, "nope", null, "2026-10-29T02:02:00.000Z"), "invalid");
});

test("a laptop keeps the file, and production Netlify uses the blob store", async () => {
  assert.equal(retentionMode({}), "file");
  assert.equal(retentionMode({ VERCEL: "1" }), "demo");
  assert.equal(retentionMode({ NETLIFY: "true" }), "blob");
  assert.equal(retentionMode({ NETLIFY: "true", WAITLIST_STORE: "demo" }), "demo");
  assert.equal(retentionMode({ NETLIFY: "true", WAITLIST_STORE: "file" }), "file");
  assert.equal(retentionMode({ WAITLIST_STORE: "blob" }), "unconfigured");
  assert.equal(retentionMode({ NETLIFY: "true", WAITLIST_STORE: "blob" }), "blob");
  assert.equal(retentionMode({ SITE_ID: "site_123", WAITLIST_STORE: "blob" }), "blob");
  assert.equal(retentionMode({ AWS_LAMBDA_FUNCTION_NAME: "waitlist", WAITLIST_STORE: "blob" }), "blob");
  assert.equal(retentionMode({ SITE_ID: "  ", AWS_LAMBDA_FUNCTION_NAME: " ", WAITLIST_STORE: "blob" }), "unconfigured");
  assert.equal(retentionMode({ WAITLIST_STORE: "neon" }), "unconfigured");
  assert.equal(retentionMode({ WAITLIST_STORE: "neon", DATABASE_URL: "postgres://example" }), "neon");

  const marked = netlifyFunctionEnv({ SITE_ID: "site_123", WAITLIST_STORE: "blob" });
  assert.equal(marked.NETLIFY, "true");
  assert.equal(retentionMode(marked), "blob");
  const fromLambda = netlifyFunctionEnv({ AWS_LAMBDA_FUNCTION_NAME: "waitlist", WAITLIST_STORE: "blob" });
  assert.equal(fromLambda.NETLIFY, "true");
  assert.equal(netlifyFunctionEnv({ WAITLIST_STORE: "blob" }).NETLIFY, undefined);
  assert.equal(netlifyFunctionEnv({ NETLIFY: "true" }).NETLIFY, "true");

  const file = join(mkdtempSync(join(tmpdir(), "gatepass-waitlist-")), "list.jsonl");
  const demo = await handleWaitlist({
    method: "POST",
    ip: "10.0.0.8",
    body: { email: "hosted@example.com", role: "investor" },
    env: { VERCEL: "1" },
    file,
    now: 50,
    hits: new Map(),
  });
  assert.equal(demo.status, 200);
  assert.equal(demo.body.retention, "sample");

  const missing = await handleWaitlist({
    method: "POST",
    ip: "10.0.0.9",
    body: { email: "hosted@example.com" },
    env: { WAITLIST_STORE: "neon" },
    file,
    now: 50,
    hits: new Map(),
  });
  assert.equal(missing.status, 503);
});

test("blob storage off Netlify does not claim the address was kept", async () => {
  const missing = await handleWaitlist({
    method: "POST",
    ip: "10.0.0.10",
    body: { email: "ops@firm.example" },
    env: { WAITLIST_STORE: "blob" },
    file: join(mkdtempSync(join(tmpdir(), "gatepass-blob-")), "list.jsonl"),
    now: 50,
    hits: new Map(),
  });
  assert.equal(missing.status, 503);
  assert.equal(missing.body.error, "That request could not be saved.");
  assert.equal(JSON.stringify(missing.body).includes("ops@firm.example"), false);
});

test("the Netlify function appends a file when WAITLIST_STORE=file", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "gatepass-fn-")), "list.jsonl");
  const previousStore = process.env.WAITLIST_STORE;
  const previousFile = process.env.WAITLIST_FILE;
  process.env.WAITLIST_STORE = "file";
  process.env.WAITLIST_FILE = file;
  try {
    const first = await handler({
      httpMethod: "POST",
      headers: {},
      blobs: "",
      body: JSON.stringify({ email: "ops@firm.example", role: "ops" }),
    });
    const second = await handler({
      httpMethod: "POST",
      headers: {},
      blobs: "",
      body: JSON.stringify({ email: "ops@firm.example", role: "ops" }),
    });
    assert.equal(first.statusCode, 200);
    assert.match(first.body, /"retention":"kept"/);
    assert.equal(second.statusCode, 200);
    assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 1);
  } finally {
    if (previousStore === undefined) delete process.env.WAITLIST_STORE;
    else process.env.WAITLIST_STORE = previousStore;
    if (previousFile === undefined) delete process.env.WAITLIST_FILE;
    else process.env.WAITLIST_FILE = previousFile;
  }
});

test("a blobs claim is passed to connectLambda", async () => {
  const keys = ["WAITLIST_STORE", "NETLIFY", "SITE_ID", "AWS_LAMBDA_FUNCTION_NAME"] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  delete process.env.WAITLIST_STORE;
  delete process.env.NETLIFY;
  delete process.env.SITE_ID;
  delete process.env.AWS_LAMBDA_FUNCTION_NAME;
  try {
    await assert.rejects(() =>
      handler({
        httpMethod: "POST",
        headers: { "x-nf-site-id": "site_123", "x-nf-deploy-id": "deploy_123" },
        blobs: Buffer.from("not-json", "utf8").toString("base64"),
        body: JSON.stringify({ email: "ops@firm.example", role: "ops" }),
      }),
    );
  } finally {
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("blob mode on a function without Netlify signals returns 503", async () => {
  const keys = ["WAITLIST_STORE", "NETLIFY", "SITE_ID", "AWS_LAMBDA_FUNCTION_NAME", "WAITLIST_FILE"] as const;
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  process.env.WAITLIST_STORE = "blob";
  delete process.env.NETLIFY;
  delete process.env.SITE_ID;
  delete process.env.AWS_LAMBDA_FUNCTION_NAME;
  try {
    const result = await handler({
      httpMethod: "POST",
      headers: {},
      blobs: "",
      body: JSON.stringify({ email: "ops@firm.example", role: "ops" }),
    });
    assert.equal(result.statusCode, 503);
    assert.match(result.body, /That request could not be saved/);
    assert.equal(result.body.includes("ops@firm.example"), false);
  } finally {
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("the waitlist function calls connectLambda and marks the Netlify runtime", () => {
  const source = readFileSync(new URL("../netlify/functions/waitlist.ts", import.meta.url), "utf8");
  assert.match(source, /connectLambda\(event\)/);
  assert.match(source, /netlifyFunctionEnv\(process\.env\)/);
});

test("product is stored with the row and the same address can join both lists", () => {
  assert.equal(normalizeProduct(undefined), "gatepass");
  assert.equal(normalizeProduct(" GUARD "), "guard");
  assert.equal(normalizeProduct("orgviz"), "gatepass");
  assert.equal(normalizeActionsPerDay("10 to 100"), "10_100");
  assert.equal(normalizeActionsPerDay("nope"), null);

  const file = join(mkdtempSync(join(tmpdir(), "gatepass-product-")), "list.jsonl");
  const at = "2026-10-30T18:00:00.000Z";
  assert.equal(
    addSignup(file, "Ada@Firm.com", "builder", at, {
      product: "guard",
      agentStack: "  MCP desk  ",
      actionsPerDay: "10_100",
    }),
    "added",
  );
  assert.equal(addSignup(file, "ada@firm.com", "ops", at, { product: "gatepass" }), "added");
  assert.equal(addSignup(file, "ada@firm.com", "builder", at, { product: "guard" }), "duplicate");
  assert.equal(addSignup(file, "ada@firm.com", "builder", at, { product: "nope" }), "duplicate");
  const lines = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { email: string; product: string; agentStack?: string; actionsPerDay?: string });
  assert.equal(lines.length, 2);
  assert.deepEqual(
    lines.map((row) => row.product),
    ["guard", "gatepass"],
  );
  assert.equal(lines[0]?.agentStack, "MCP desk");
  assert.equal(lines[0]?.actionsPerDay, "10_100");
});

test("a legacy file row without product counts as gatepass", () => {
  const file = join(mkdtempSync(join(tmpdir(), "gatepass-legacy-")), "list.jsonl");
  const at = "2026-10-30T18:00:00.000Z";
  appendLegacy(file, { email: "old@firm.example", role: "ops", at });
  assert.equal(addSignup(file, "old@firm.example", "ops", at, { product: "gatepass" }), "duplicate");
  assert.equal(addSignup(file, "old@firm.example", "ops", at, { product: "guard" }), "added");
});

test("blob JSON keeps product on the email plus product key", async () => {
  const saved = new Map<string, string>();
  const bucket = {
    async get(key: string) {
      return saved.get(key) ?? null;
    },
    async set(key: string, value: string) {
      saved.set(key, value);
    },
  };
  const at = "2026-10-30T18:00:00.000Z";
  assert.equal(
    await rememberBlob("Guard@Firm.example", at, { role: "builder", product: "guard", agentStack: "MCP", actionsPerDay: "under_10" }, bucket),
    "added",
  );
  assert.equal(await rememberBlob("guard@firm.example", at, { role: "ops", product: "gatepass" }, bucket), "added");
  assert.equal(await rememberBlob("guard@firm.example", at, { product: "guard" }, bucket), "duplicate");
  const guard = JSON.parse(saved.get("guard:guard@firm.example") ?? "null") as { product: string; agentStack: string; actionsPerDay: string };
  assert.equal(guard.product, "guard");
  assert.equal(guard.agentStack, "MCP");
  assert.equal(guard.actionsPerDay, "under_10");
  const gatepass = JSON.parse(saved.get("gatepass:guard@firm.example") ?? "null") as { product: string };
  assert.equal(gatepass.product, "gatepass");
});

test("the waitlist handler keeps a guard product and confirms in the page", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "gatepass-guard-post-")), "list.jsonl");
  const first = await handleWaitlist({
    method: "POST",
    ip: "10.2.0.1",
    body: {
      email: "Guard@Firm.example",
      role: "builder",
      product: "guard",
      agentStack: " MCP ",
      actionsPerDay: "10 to 100",
    },
    env: { WAITLIST_STORE: "file" },
    file,
    now: 20,
    hits: new Map(),
  });
  const second = await handleWaitlist({
    method: "POST",
    ip: "10.2.0.2",
    body: { email: "guard@firm.example", product: "gatepass", role: "ops" },
    env: { WAITLIST_STORE: "file" },
    file,
    now: 21,
    hits: new Map(),
  });
  const unknown = await handleWaitlist({
    method: "POST",
    ip: "10.2.0.3",
    body: { email: "other@firm.example", product: "orgviz" },
    env: { WAITLIST_STORE: "file" },
    file,
    now: 22,
    hits: new Map(),
  });
  assert.equal(first.status, 200);
  assert.equal(first.body.retention, "kept");
  assert.equal(first.body.product, "guard");
  assert.equal(first.body.confirm, "in_app");
  assert.equal(second.status, 200);
  assert.equal(second.body.product, "gatepass");
  assert.equal(unknown.body.product, "gatepass");
  const lines = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as { product: string; agentStack?: string; actionsPerDay?: string });
  assert.equal(lines.length, 3);
  assert.equal(lines[0]?.product, "guard");
  assert.equal(lines[0]?.agentStack, "MCP");
  assert.equal(lines[0]?.actionsPerDay, "10_100");
  assert.equal(queueWaitlistConfirm({ email: "a@b.co", product: "guard" }).sent, false);
  assert.equal(queueWaitlistConfirm({ email: "a@b.co", product: "guard" }).reason, "mail_provider_unconfigured");
});

test("waitlist store names the blob store and keys entries by email and product", () => {
  const store = readSource(new URL("../server/store.ts", import.meta.url), "utf8");
  assert.match(store, /gatepass-waitlist/);
  assert.match(store, /waitlistSlot\(row.email, row.product\)/);
  assert.equal(waitlistSlot("ada@firm.example", "guard"), "guard:ada@firm.example");
  const confirm = readSource(new URL("../server/confirm.ts", import.meta.url), "utf8");
  assert.equal(confirm.toLowerCase().includes("resend"), false);
  assert.match(confirm, /mail_provider_unconfigured/);
});

function appendLegacy(file: string, row: { email: string; role: string; at: string }): void {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(row)}\n`, "utf8");
}

test("a burst from one address is limited", () => {
  const hits = new Map<string, number[]>();
  const now = 1_000_000;
  for (let i = 0; i < 5; i += 1) assert.equal(allowRequest("127.0.0.1", now + i, hits), true);
  assert.equal(allowRequest("127.0.0.1", now + 6, hits), false);
  assert.equal(allowRequest("127.0.0.1", now + 61_000, hits), true);
});

test("a honeypot, a bad origin, and an oversized body do not keep an address", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "gatepass-guard-")), "list.jsonl");
  const honeypot = await handleWaitlist({
    method: "POST",
    ip: "10.9.0.1",
    body: { email: "hidden@firm.example", website: "https://spam.example" },
    env: { WAITLIST_STORE: "file" },
    file,
    now: 30,
    hits: new Map(),
  });
  assert.equal(honeypot.status, 200);
  assert.equal(honeypot.body.ok, true);
  assert.equal(JSON.stringify(honeypot.body).includes("hidden@firm.example"), false);
  assert.equal(existsSync(file), false);

  const blocked = await handleWaitlist({
    method: "POST",
    ip: "10.9.0.2",
    body: { email: "ada@firm.example" },
    origin: "https://evil.example",
    env: { WAITLIST_STORE: "file" },
    file,
    now: 31,
    hits: new Map(),
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error, "That request could not be saved.");
  assert.equal(originAllowed("https://signup.usegatepass.com", {}), true);

  const large = await handleWaitlist({
    method: "POST",
    ip: "10.9.0.3",
    body: { email: "ada@firm.example" },
    rawLength: 5000,
    env: { WAITLIST_STORE: "file" },
    file,
    now: 32,
    hits: new Map(),
  });
  assert.equal(large.status, 400);
  assert.equal(existsSync(file), false);
});

test("the KV limiter counts a hashed key and stops the sixth try", async () => {
  const saved = new Map<string, string>();
  const kv = {
    async get(key: string) {
      return saved.get(key) ?? null;
    },
    async put(key: string, value: string) {
      saved.set(key, value);
    },
  };
  for (let i = 0; i < 5; i += 1) assert.equal(await allowKv(kv, "203.0.113.8", 1_000 + i), true);
  assert.equal(await allowKv(kv, "203.0.113.8", 1_006), false);
  assert.equal([...saved.keys()].some((key) => key.includes("203.0.113.8")), false);
});
