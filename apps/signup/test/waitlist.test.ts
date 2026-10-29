import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isEmail, normalizeRole } from "../src/email.js";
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

test("a burst from one address is limited", () => {
  const hits = new Map<string, number[]>();
  const now = 1_000_000;
  for (let i = 0; i < 5; i += 1) assert.equal(allowRequest("127.0.0.1", now + i, hits), true);
  assert.equal(allowRequest("127.0.0.1", now + 6, hits), false);
  assert.equal(allowRequest("127.0.0.1", now + 61_000, hits), true);
});
