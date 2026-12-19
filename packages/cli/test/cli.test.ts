import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createRequire } from "node:module";
import { buildSamePartyDecision } from "@gatepass/kit";
import { run } from "../src/main.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;

test("duplicate keys in a record file are refused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-dup-"));
  const file = join(dir, "decision.json");
  writeFileSync(file, '{"kind":"gatepass.decision","kind":"gatepass.decision"}\n');
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(await run(["verify", file]), 1);
  } finally {
    process.stdout.write = write;
  }
  assert.match(lines.join(""), /Duplicate JSON keys/);
});

test("verify names a sample key", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-sample-key-"));
  const file = join(dir, "decision.json");
  assert.equal(await run(["sample", "--out", file]), 0);
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(await run(["verify", file]), 0);
  } finally {
    process.stdout.write = write;
  }
  const text = lines.join("");
  assert.match(text, /Sample key/);
  assert.equal(/\bdemo\b/i.test(text), false);
  assert.equal(text.includes("\u2014"), false);
});

test("--sample is the installed command", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-flag-"));
  const file = join(dir, "decision.json");
  assert.equal(await run(["--sample", "--out", file]), 0);
  const doc = JSON.parse(readFileSync(file, "utf8")) as {
    kind: string;
    namespaceId: string;
    policyId: string;
    playbookId: string;
    firmId: string;
  };
  assert.equal(doc.kind, "gatepass.decision");
  assert.equal(doc.namespaceId, "ns_sample_desk");
  assert.equal(doc.policyId, "tier-sample-v1");
  const shown = [doc.namespaceId, doc.policyId, doc.playbookId, doc.firmId].join(" ");
  assert.equal(/\bdemo\b/i.test(shown), false);
  assert.equal(/synthetic/i.test(shown), false);
});

test("sample writes a record the verify command accepts", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-"));
  const file = join(dir, "decision.json");
  const args = join(dir, "args.json");
  assert.equal(await run(["sample", "--out", file]), 0);
  const doc = JSON.parse(readFileSync(file, "utf8")) as { kind: string; id: string };
  assert.equal(doc.kind, "gatepass.decision");
  assert.equal(await run(["verify", file]), 0);
  writeFileSync(args, JSON.stringify({ caseRef: "ACAT-1182", body: "changed" }));
  assert.equal(await run(["verify", file, "--args", args]), 1);
  const broken = JSON.parse(readFileSync(file, "utf8")) as { result: string };
  broken.result = "executed";
  const tampered = join(dir, "tampered.json");
  writeFileSync(tampered, JSON.stringify(broken));
  assert.equal(await run(["verify", tampered]), 1);
  const sameParty = join(dir, "same-party.json");
  writeFileSync(sameParty, JSON.stringify(buildSamePartyDecision(policy)));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(await run(["verify", sameParty]), 1);
  } finally {
    process.stdout.write = write;
  }
  const text = lines.join("");
  const targets = join(dir, "targets.json");
  writeFileSync(targets, JSON.stringify([{ key: "path", input: "notes.txt", resolved: "/tmp/notes.txt" }]));
  const targetLines: string[] = [];
  process.stdout.write = ((chunk: string | Uint8Array) => {
    targetLines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(await run(["verify", file, "--targets", targets]), 1);
  } finally {
    process.stdout.write = write;
  }
  assert.match(targetLines.join(""), /Tampered/);
  assert.match(targetLines.join(""), /target_unbound/);
  assert.match(text, /Rejected/);
  assert.match(text, /same_party/);
  assert.match(text, /same party/);
});

test("evidence writes sample data and verify reads the draft-14 receipt", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-evidence-cli-"));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(await run(["evidence", "--agent", "drafter-02", "--from", "2026-10-28", "--to", "2026-10-28", "--out", dir]), 0);
  } finally {
    process.stdout.write = write;
  }
  assert.match(lines.join(""), /Sample data/);
  assert.match(lines.join(""), /No customers/);
  const activity = JSON.parse(readFileSync(join(dir, "activity.json"), "utf8")) as {
    decisions: Array<{ record: { id: string }; args: Record<string, unknown> }>;
    outcomes: Array<{ id: string; decisionRecordId: string }>;
  };
  const first = activity.decisions[0];
  const outcome = activity.outcomes[0];
  if (!first || !outcome) throw new Error("missing sample rows");
  const args = join(dir, "args.json");
  writeFileSync(args, JSON.stringify(first.args));
  assert.equal(await run(["verify", join(dir, "receipts", `${first.record.id}.dsse.json`), "--args", args]), 0);
  assert.equal(await run(["verify", join(dir, "receipts", `${first.record.id}.cose`), "--args", args]), 0);
  assert.equal(
    await run([
      "verify",
      join(dir, "receipts", `${outcome.id}.dsse.json`),
      "--decision",
      join(dir, "receipts", `${outcome.decisionRecordId}.dsse.json`),
    ]),
    0,
  );
  assert.equal(await run(["evidence", "--agent", "nobody", "--from", "2026-10-28", "--to", "2026-10-28", "--out", dir]), 1);
  assert.equal(await run(["evidence", "--agent", "drafter-02", "--from", "2026-10-28", "--to", "2026-10-28", "--out", dir, "--profile", "other"]), 2);
});

test("evidence --profile finra-2027 writes the restricted-class summary", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-finra-cli-"));
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(
      await run([
        "evidence",
        "--agent",
        "pay_clerk_01",
        "--from",
        "2026-12-10",
        "--to",
        "2026-12-10",
        "--out",
        dir,
        "--profile",
        "finra-2027",
      ]),
      0,
    );
  } finally {
    process.stdout.write = write;
  }
  const text = lines.join("");
  assert.match(text, /SYNTHETIC/);
  assert.match(text, /No customers/);
  assert.match(text, /finra-2027/);
  const summary = readFileSync(join(dir, "FINRA-2027.md"), "utf8");
  assert.match(summary, /mapped to FINRA's 2027 Oversight Report effective practices/);
  assert.equal(/\bFINRA[-\s]+compliant\b/i.test(summary), false);
  const finra = JSON.parse(readFileSync(join(dir, "finra-columns.json"), "utf8")) as { rule3260: string };
  assert.match(finra.rule3260, /3260/);
});
