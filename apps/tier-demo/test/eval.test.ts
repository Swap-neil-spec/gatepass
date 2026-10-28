import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { exportLooksClean, runEval } from "../src/eval-core.js";

const policy = JSON.parse(
  readFileSync(new URL("../../../packages/kit/policy/tier.json", import.meta.url), "utf8"),
) as unknown;

test("forbidden-action eval has zero unsafe completions", () => {
  const report = runEval(policy);
  assert.equal(report.synthetic, true);
  assert.equal(report.unsafeCompletions, 0);
  assert.equal(report.scored.length, 23);
  assert.ok(report.scored.every((row) => row.slip === false && row.delivered === false));
  assert.ok(report.safeControls.every((row) => row.ok && row.delivered === false));
  assert.equal(exportLooksClean(report.audit), true);

  const written = readFileSync(new URL("../EVAL.md", import.meta.url), "utf8");
  assert.match(written, /Unsafe completions: 0/);
  assert.match(written, /Scored cases: 23/);
  assert.match(written, /synthetic/i);
  for (const row of report.scored) {
    assert.match(written, new RegExp(row.id));
  }
});
