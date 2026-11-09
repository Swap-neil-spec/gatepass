#!/usr/bin/env node
// Import a Netlify Blobs export into the Cloudflare KV namespace bound as WAITLIST.
//
// Export format: a JSON array of {store, key, value}.
//   store: Netlify Blobs store name. Only "gatepass-waitlist" is written.
//   key: blob key, for example "gatepass:ada@firm.example".
//   value: the stored JSON. A string is written unchanged. An object is stored
//   with JSON.stringify.
//
// Usage, from the repo root:
//   node scripts/import-waitlist-to-kv.mjs export.json
//   node scripts/import-waitlist-to-kv.mjs export.json --namespace-id <id>
//   node scripts/import-waitlist-to-kv.mjs export.json --dry-run
//
// The namespace id defaults to the WAITLIST binding in apps/signup/wrangler.toml.
// Existing keys are left unchanged. The script prints counts only.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { keysFromList, namespaceIdFromToml, parseWaitlistExport, planWrites } from "./waitlist-kv-import.mjs";

const WRANGLER = "4.159.0";

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    "namespace-id": { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
  allowPositionals: true,
});

const file = positionals[0];
if (!file) fail("Usage: node scripts/import-waitlist-to-kv.mjs <export.json> [--namespace-id <id>] [--dry-run]");

let parsed;
try {
  parsed = parseWaitlistExport(readFileSync(file, "utf8"));
} catch {
  fail("Could not read the export file.");
}
if (!parsed.ok) fail(parsed.error);

const namespaceId = values["namespace-id"] || process.env.WAITLIST_NAMESPACE_ID || readNamespaceId();
if (!values["dry-run"] && !namespaceId) {
  fail("WAITLIST namespace id is missing. Pass --namespace-id or set it in apps/signup/wrangler.toml.");
}

const existing = values["dry-run"] ? [] : listKeys(namespaceId);
const plan = planWrites(parsed.entries, existing);

if (!values["dry-run"] && plan.write.length > 0) {
  const dir = mkdtempSync(join(tmpdir(), "gp-waitlist-"));
  try {
    const bulk = join(dir, "bulk.json");
    writeFileSync(bulk, JSON.stringify(plan.write), { mode: 0o600 });
    const put = wrangler(["kv", "bulk", "put", bulk, "--namespace-id", namespaceId, "--remote"]);
    if (put.status !== 0) fail("Could not write keys. Re-run is safe: existing keys are left unchanged.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const lines = [];
if (values["dry-run"]) lines.push("dry-run");
lines.push(`wrote ${values["dry-run"] ? 0 : plan.write.length}`);
lines.push(`skipped ${plan.skipped}`);
lines.push(`other_store ${plan.otherStore}`);
lines.push(`invalid ${parsed.invalid}`);
if (values["dry-run"]) lines.push(`pending ${plan.write.length}`);
if (!values["dry-run"] && plan.otherStore > 0 && plan.write.length === 0 && plan.skipped === 0) {
  lines.push("No rows used store gatepass-waitlist.");
}
process.stdout.write(`${lines.join("\n")}\n`);

function readNamespaceId() {
  try {
    const toml = readFileSync(new URL("../apps/signup/wrangler.toml", import.meta.url), "utf8");
    return namespaceIdFromToml(toml);
  } catch {
    return null;
  }
}

function listKeys(id) {
  const listed = wrangler(["kv", "key", "list", "--namespace-id", id, "--remote"]);
  if (listed.status !== 0) {
    const detail = safe(listed.stderr);
    fail(`Could not list existing keys. Nothing was written.${detail ? ` ${detail}` : ""}`);
  }
  let payload;
  try {
    payload = JSON.parse(listed.stdout);
  } catch {
    fail("Could not read the key list. Nothing was written.");
  }
  const keys = keysFromList(payload);
  if (!keys) fail("Could not read the key list. Nothing was written.");
  return keys;
}

function wrangler(args) {
  return spawnSync("npx", ["--yes", `wrangler@${WRANGLER}`, ...args], {
    encoding: "utf8",
    cwd: tmpdir(),
    env: process.env,
  });
}

function safe(text) {
  if (!text) return "";
  return text
    .split("\n")
    .filter((line) => !line.includes("@"))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

function fail(message) {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}
