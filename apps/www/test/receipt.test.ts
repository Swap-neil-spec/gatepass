import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

function verify(file: string): { status: number | null; stdout: string; stderr: string } {
  const path = new URL(file, root).pathname;
  const result = spawnSync("npx", ["--yes", "gatepass-verify@0.2.0", path], {
    encoding: "utf8",
    timeout: 120000,
  });
  return { status: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

test("receipt.json is a decision record the published CLI calls Valid", () => {
  const result = verify("public/receipt.json");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\[1\] Valid  gatepass  dr_acat_1182/);
  assert.match(result.stdout, /pass  argsHash  approved and executed argsHash match/);
  assert.match(result.stdout, /1 records, 1 valid/);
  const file = read("public/receipt.json");
  assert.match(file, /"profile": "gatepass-decision-record"/);
  assert.equal(file.includes("witness"), false);
  assert.equal(/\b(sample|demo|mars)\b/i.test(file), false);
});

test("receipt-tampered.json is the same record with settled_at_clearing and a Tampered verdict", () => {
  const result = verify("public/receipt-tampered.json");
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /\[1\] Tampered  gatepass  dr_acat_1182/);
  assert.match(result.stdout, /fail  argsHash  approved argsHash and executed argsHash differ/);
  const file = read("public/receipt-tampered.json");
  assert.match(file, /settled_at_clearing/);
  assert.equal(/\b(sample|demo|mars)\b/i.test(file), false);
});

test("the page shows the CLI output and does not call a mismatch Malformed", () => {
  const home = read("index.html");
  const landing = read("src/landing.ts");
  assert.match(home, /Download receipt\.json/);
  assert.match(home, /npx gatepass-verify receipt\.json/);
  assert.match(landing, /Download receipt\.json/);
  assert.match(landing, /Download receipt-tampered\.json/);
  assert.match(landing, /Decision record passed the checks that were present\./);
  assert.match(landing, /approved argsHash and executed argsHash differ/);
  assert.equal(landing.includes("Malformed"), false);
  assert.equal(home.includes("Malformed"), false);
  assert.match(landing, /The CLI does not print Rejected/);
});
