import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isEmail, normalizeRole } from "../src/email.js";
import { handler } from "../netlify/functions/waitlist.js";
import { handleWaitlist } from "../server/handle.js";
import { addSignup, allowRequest, retentionMode } from "../server/store.js";

test("email check accepts a normal address and rejects blanks", () => {
  assert.equal(isEmail("ada@firm.com"), true);
  assert.equal(isEmail("not-an-email"), false);
  assert.equal(isEmail("a@b.c"), false);
  assert.equal(normalizeRole("builder"), "builder");
  assert.equal(normalizeRole("ops"), "ops");
  assert.equal(normalizeRole("compliance"), "compliance");
  assert.equal(normalizeRole("investor"), null);
  assert.equal(normalizeRole("other"), null);
});

test("the same address is stored once", () => {
  const file = join(mkdtempSync(join(tmpdir(), "gatepass-waitlist-")), "list.jsonl");
  assert.equal(addSignup(file, "Ada@Firm.com", "operator", "2026-10-29T02:00:00.000Z"), "added");
  assert.equal(addSignup(file, "ada@firm.com", "builder", "2026-10-29T02:01:00.000Z"), "duplicate");
  assert.equal(addSignup(file, "nope", null, "2026-10-29T02:02:00.000Z"), "invalid");
});

test("a laptop keeps the file, a host without a database does not", async () => {
  assert.equal(retentionMode({}), "file");
  assert.equal(retentionMode({ VERCEL: "1" }), "demo");
  assert.equal(retentionMode({ NETLIFY: "true" }), "demo");
  assert.equal(retentionMode({ NETLIFY: "true", WAITLIST_STORE: "file" }), "file");
  assert.equal(retentionMode({ WAITLIST_STORE: "blob" }), "unconfigured");
  assert.equal(retentionMode({ NETLIFY: "true", WAITLIST_STORE: "blob" }), "blob");
  assert.equal(retentionMode({ WAITLIST_STORE: "neon" }), "unconfigured");
  assert.equal(retentionMode({ WAITLIST_STORE: "neon", DATABASE_URL: "postgres://example" }), "neon");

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
  assert.equal(demo.body.retention, "demo");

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
      body: JSON.stringify({ email: "ops@firm.example", role: "ops" }),
    });
    const second = await handler({
      httpMethod: "POST",
      headers: {},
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

test("a burst from one address is limited", () => {
  const hits = new Map<string, number[]>();
  const now = 1_000_000;
  for (let i = 0; i < 5; i += 1) assert.equal(allowRequest("127.0.0.1", now + i, hits), true);
  assert.equal(allowRequest("127.0.0.1", now + 6, hits), false);
  assert.equal(allowRequest("127.0.0.1", now + 61_000, hits), true);
});
