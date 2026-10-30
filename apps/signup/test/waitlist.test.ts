import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { isEmail, normalizeRole } from "../src/email.js";
import { handler } from "../netlify/functions/waitlist.js";
import { handleWaitlist } from "../server/handle.js";
import { addSignup, allowRequest, netlifyFunctionEnv, retentionMode } from "../server/store.js";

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
  assert.equal(missing.body.error, "Blob storage only runs on Netlify. The address was not kept.");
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
    assert.match(result.body, /Blob storage only runs on Netlify/);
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

test("a burst from one address is limited", () => {
  const hits = new Map<string, number[]>();
  const now = 1_000_000;
  for (let i = 0; i < 5; i += 1) assert.equal(allowRequest("127.0.0.1", now + i, hits), true);
  assert.equal(allowRequest("127.0.0.1", now + 6, hits), false);
  assert.equal(allowRequest("127.0.0.1", now + 61_000, hits), true);
});
