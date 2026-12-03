import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { runPrototype } from "../src/prototype.ts";
import { ACTIONABLE_DENIALS_COMMIT, ELICITATION_REVISION, SEP2848_COMMIT } from "../src/sep2848.js";
import { SEP2643_COMMIT } from "../src/sep2643.js";

test("the one-command prototype matches the checked-in report", async () => {
  const dir = mkdtempSync(`${tmpdir()}/gatepass-prototype-`);
  const { report } = await runPrototype(dir);
  const expected = readFileSync(new URL("../prototype/expected.txt", import.meta.url), "utf8");
  assert.equal(report.trim(), expected.trim());
  assert.match(report, /approved-executed/);
  assert.match(report, /denied-not-executed/);
  assert.match(report, /execution-error/);
  assert.match(report, /outcome-unknown/);
  assert.match(report, /approved-not-executed/);
  assert.match(report, /signed refusal/);
});

test("the prototype note names the draft revisions and stays experimental", () => {
  const doc = readFileSync(new URL("../../../docs/SEP-2643-2848-PROTOTYPE.md", import.meta.url), "utf8");
  assert.match(doc, new RegExp(SEP2643_COMMIT));
  assert.match(doc, new RegExp(SEP2848_COMMIT));
  assert.match(doc, new RegExp(ACTIONABLE_DENIALS_COMMIT));
  assert.match(doc, new RegExp(ELICITATION_REVISION));
  assert.match(doc, /draft/);
  assert.match(doc, /experimental/);
  assert.match(doc, /designed to support recordkeeping/);
  assert.match(doc, /npm run prototype:sep/);
  assert.doesNotMatch(doc, /compliant/);
  assert.doesNotMatch(doc, /\u2014/);
});
