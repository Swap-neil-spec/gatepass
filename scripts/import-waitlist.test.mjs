import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { keysFromList, namespaceIdFromToml, parseWaitlistExport, planWrites, WAITLIST_STORE_NAME } from "./waitlist-kv-import.mjs";

const secret = "ada@firm.example";

test("the export is an array of store, key, and value", () => {
  const parsed = parseWaitlistExport(
    JSON.stringify([
      { store: WAITLIST_STORE_NAME, key: `gatepass:${secret}`, value: { email: secret, product: "gatepass" } },
      { store: WAITLIST_STORE_NAME, key: `gatepass:${secret}`, value: "{\"email\":\"dup\"}" },
      { store: "other-store", key: "gatepass:other@firm.example", value: "{}" },
      { store: "", key: "x", value: "{}" },
      { key: "missing-store", value: "{}" },
    ]),
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.invalid, 2);
  const plan = planWrites(parsed.entries, new Set([`gatepass:${secret}`]));
  assert.equal(plan.write.length, 0);
  assert.equal(plan.skipped, 2);
  assert.equal(plan.otherStore, 1);

  const fresh = planWrites(parsed.entries, []);
  assert.equal(fresh.write.length, 1);
  assert.equal(fresh.write[0].key, `gatepass:${secret}`);
  assert.equal(JSON.parse(fresh.write[0].value).email, secret);
  assert.equal(fresh.skipped, 1);
});

test("a second pass writes nothing when the key already exists", () => {
  const row = { store: WAITLIST_STORE_NAME, key: `gatepass:${secret}`, value: "{\"email\":\"kept\"}" };
  const first = planWrites([row], []);
  const second = planWrites([row, row], new Set(first.write.map((item) => item.key)));
  assert.equal(first.write.length, 1);
  assert.equal(second.write.length, 0);
  assert.equal(second.skipped, 2);
});

test("key list JSON uses name or key and does not require values", () => {
  assert.deepEqual(keysFromList([{ name: "gatepass:a@b.co" }, { key: "mars:a@b.co" }]), ["gatepass:a@b.co", "mars:a@b.co"]);
  assert.equal(keysFromList({ result: ["one"] })?.[0], "one");
  assert.equal(keysFromList({ nope: true }), null);
});

test("the signup wrangler file is the namespace id source", () => {
  const toml = readFileSync(new URL("../apps/signup/wrangler.toml", import.meta.url), "utf8");
  assert.equal(namespaceIdFromToml(toml), "c3f41fe5c7fb4ba8b749319f89db7fa9");
  assert.match(toml, /binding = "WAITLIST"/);
});

test("dry-run prints counts and not the address", () => {
  const dir = mkdtempSync(join(tmpdir(), "gp-export-"));
  const file = join(dir, "export.json");
  writeFileSync(
    file,
    JSON.stringify([{ store: WAITLIST_STORE_NAME, key: `gatepass:${secret}`, value: `{"email":"${secret}"}` }]),
  );
  const script = fileURLToPath(new URL("./import-waitlist-to-kv.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, file, "--dry-run"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /dry-run/);
  assert.match(result.stdout, /pending 1/);
  assert.equal(result.stdout.includes(secret), false);
  assert.equal(result.stderr.includes(secret), false);
  assert.equal(result.stdout.includes("@"), false);
});
