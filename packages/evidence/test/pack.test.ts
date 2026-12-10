import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { FINRA_2027_AI_URL, FINRA_2027_CLAIM, FINRA_2027_QUOTES } from "../src/finra2027.js";
import { verifyEvidence, writeEvidence } from "../src/pack.js";
import { RESTRICTED_AGENT_ID, RESTRICTED_DAY, restrictedDesk } from "../src/restricted-desk.js";
import { sampleDesk } from "../src/sample.js";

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

test("finra-2027 maps the restricted-class playbook and keeps the 3260 row", async () => {
  const desk = await restrictedDesk();
  const left = mkdtempSync(join(tmpdir(), "gatepass-finra-"));
  const right = mkdtempSync(join(tmpdir(), "gatepass-finra-"));
  const query = {
    desk,
    agentId: RESTRICTED_AGENT_ID,
    from: RESTRICTED_DAY,
    to: RESTRICTED_DAY,
    profile: "finra-2027" as const,
  };
  const first = writeEvidence({ ...query, outDir: left });
  const second = writeEvidence({ ...query, outDir: right });
  assert.equal(first.manifestHash, second.manifestHash);
  const check = verifyEvidence(left);
  assert.equal(check.ok, true, check.errors.join(","));
  const markdown = readFileSync(join(left, "FINRA-2027.md"), "utf8");
  const machine = JSON.parse(readFileSync(join(left, "finra-2027.json"), "utf8")) as {
    claim: string;
    source: { url: string };
    quotes: Record<string, string>;
    permitTouches: Array<{ systemClass: string }>;
    booksAndRecords: { rule3260Kept: boolean };
    phasedImplementation: { mapped: boolean };
  };
  assert.equal(machine.claim, FINRA_2027_CLAIM);
  assert.equal(machine.source.url, FINRA_2027_AI_URL);
  assert.equal(machine.booksAndRecords.rule3260Kept, true);
  assert.equal(machine.phasedImplementation.mapped, false);
  for (const quote of Object.values(FINRA_2027_QUOTES)) {
    assert.equal(markdown.includes(quote), true);
    assert.equal(machine.quotes[quoteKey(quote)] ?? packedQuote(machine, quote), quote);
  }
  assert.equal(/\bFINRA[-\s]+compliant\b/i.test(markdown), false);
  assert.match(markdown, /SYNTHETIC/);
  assert.match(markdown, /No customers/);
  assert.match(markdown, /does not detect deepfakes/);
  const classes = new Set(machine.permitTouches.map((row) => row.systemClass));
  assert.deepEqual([...classes].sort(), ["account_modification", "payment", "trading"]);
  const activity = JSON.parse(readFileSync(join(left, "activity.json"), "utf8")) as {
    decisions: Array<{ scenario: string; reason: string; record: { result: string; approverId: string | null; argsHash: string }; args: { amount?: string } }>;
    outcomes: Array<{ effect: string; disposition: string }>;
  };
  const byScenario = (name: string) => activity.decisions.filter((row) => row.scenario === name);
  const denied = byScenario("deny_without_dr");
  assert.equal(denied.length, 3);
  assert.equal(denied.every((row) => row.reason === "restricted_class_approval_missing" && row.record.approverId === null), true);
  const approved = byScenario("approve_exact");
  assert.equal(approved.length, 2);
  assert.equal(approved.every((row) => row.record.result === "would_have_sent" && row.record.approverId === "ops_j_rivera"), true);
  const drifted = byScenario("drift_rejected");
  assert.equal(drifted.length, 1);
  assert.equal(drifted[0]?.reason, "arguments_changed");
  assert.equal(drifted[0]?.args.amount, "250.01");
  assert.notEqual(drifted[0]?.record.argsHash, approved[0]?.record.argsHash);
  const stopped = byScenario("kill_switch");
  assert.equal(stopped[0]?.reason, "agent_revoked");
  assert.equal(stopped[0]?.record.argsHash, approved[0]?.record.argsHash);
  assert.equal(activity.outcomes.length, 2);
  assert.equal(activity.outcomes.every((row) => row.effect === "shadow" && row.disposition === "approved-executed"), true);
  const finra = JSON.parse(readFileSync(join(left, "finra-columns.json"), "utf8")) as { rule3260: string };
  assert.match(finra.rule3260, /3260/);
  const scope = JSON.parse(readFileSync(join(left, "scope.json"), "utf8")) as { restrictedSystemClass: { permitTouches: unknown[] } };
  assert.equal(scope.restrictedSystemClass.permitTouches.length, 3);
});

test("docs keep the 2027 map and do not claim compliance", () => {
  const root = fileURLToPath(new URL("../../..", import.meta.url));
  const paths = [
    join(root, "README.md"),
    join(root, "docs/DECISION_RECORD.md"),
    join(root, "docs/EVIDENCE.md"),
    join(root, "packages/evidence/README.md"),
    join(root, "packages/cli/README.md"),
    join(root, "packages/kit/README.md"),
  ];
  for (const path of paths) {
    const text = readFileSync(path, "utf8");
    assert.equal(/\bFINRA[-\s]+compliant\b/i.test(text), false, path);
  }
  const readme = readFileSync(join(root, "README.md"), "utf8");
  assert.match(readme, /mapped to FINRA's 2027 Oversight Report effective practices/);
});

function quoteKey(quote: string): string {
  const entries = Object.entries(FINRA_2027_QUOTES);
  return entries.find(([, value]) => value === quote)?.[0] ?? "";
}

function packedQuote(machine: { quotes: Record<string, string> }, quote: string): string {
  return Object.values(machine.quotes).includes(quote) ? quote : "";
}

test("a date window with no calls still writes a sample bundle", async () => {
  const desk = await sampleDesk();
  const dir = mkdtempSync(join(tmpdir(), "gatepass-evidence-empty-"));
  writeEvidence({ desk, agentId: "drafter-02", from: "2026-10-29", to: "2026-10-29", outDir: dir });
  const activity = JSON.parse(readFileSync(join(dir, "activity.json"), "utf8")) as { decisions: unknown[] };
  assert.equal(activity.decisions.length, 0);
  const check = verifyEvidence(dir);
  assert.equal(check.ok, true, check.errors.join(","));
});
