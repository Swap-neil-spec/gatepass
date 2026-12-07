import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { sampleDesk } from "../src/sample.js";
import { verifyEvidence, writeEvidence } from "../src/pack.js";

test("the sample bundle answers the five questions and verifies offline", async () => {
  const desk = await sampleDesk();
  const left = mkdtempSync(join(tmpdir(), "gatepass-evidence-"));
  const right = mkdtempSync(join(tmpdir(), "gatepass-evidence-"));
  const query = { desk, agentId: "drafter-02", from: "2026-10-28", to: "2026-10-28" };
  const first = writeEvidence({ ...query, outDir: left });
  const second = writeEvidence({ ...query, outDir: right });
  assert.equal(first.manifestHash, second.manifestHash);
  assert.deepEqual(first.files, second.files);
  const check = verifyEvidence(left);
  assert.equal(check.ok, true, check.errors.join(","));
  assert.equal(check.manifestHash, first.manifestHash);
  const readme = readFileSync(join(left, "README.txt"), "utf8");
  assert.match(readme, /SAMPLE DATA/);
  assert.match(readme, /No customers/);
  for (const name of ["owner.json", "scope.json", "agent.json", "revocations.json", "activity.json"]) {
    assert.equal(first.files.includes(name), true);
  }
  const finra = JSON.parse(readFileSync(join(left, "finra-columns.json"), "utf8")) as { rule3260: string; rows: unknown[] };
  assert.match(finra.rule3260, /3260/);
  assert.equal(finra.rows.length >= 8, true);
  const regulator = JSON.parse(readFileSync(join(left, "regulator-columns.json"), "utf8")) as { rows: unknown[] };
  assert.equal(regulator.rows.length, 5);
  const activity = JSON.parse(readFileSync(join(left, "activity.json"), "utf8")) as { decisions: unknown[]; outcomes: Array<{ effect: string }> };
  assert.equal(activity.decisions.length >= 2, true);
  assert.equal(activity.outcomes[0]?.effect, "shadow");
  const revoked = JSON.parse(readFileSync(join(left, "revocations.json"), "utf8")) as { revocations: unknown[] };
  assert.equal(revoked.revocations.length, 1);
  const tampered = join(left, "owner.json");
  writeFileSync(tampered, readFileSync(tampered, "utf8").replace("Demo BD", "Other"));
  const broken = verifyEvidence(left);
  assert.equal(broken.ok, false);
  assert.equal(broken.errors.includes("hash:owner.json"), true);
});

test("the shipped sample bundle matches a fresh write", async () => {
  const desk = await sampleDesk();
  const dir = mkdtempSync(join(tmpdir(), "gatepass-evidence-shipped-"));
  const written = writeEvidence({ desk, agentId: "drafter-02", from: "2026-10-28", to: "2026-10-28", outDir: dir });
  const shipped = fileURLToPath(new URL("../fixtures/sample-bundle", import.meta.url));
  const line = readFileSync(join(shipped, "MANIFEST.sha256"), "utf8");
  assert.equal(line.startsWith(written.manifestHash), true);
  const check = verifyEvidence(shipped);
  assert.equal(check.ok, true, check.errors.join(","));
});

test("a date window with no calls still writes a sample bundle", async () => {
  const desk = await sampleDesk();
  const dir = mkdtempSync(join(tmpdir(), "gatepass-evidence-empty-"));
  writeEvidence({ desk, agentId: "drafter-02", from: "2026-10-29", to: "2026-10-29", outDir: dir });
  const activity = JSON.parse(readFileSync(join(dir, "activity.json"), "utf8")) as { decisions: unknown[] };
  assert.equal(activity.decisions.length, 0);
  const check = verifyEvidence(dir);
  assert.equal(check.ok, true, check.errors.join(","));
});
