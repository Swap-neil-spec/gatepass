import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { verify, VERDICT_LABELS, type VerifyOptions, type VerifyResult } from "gatepass-verify";
import { mandateFromBundle } from "../src/model/mandate.js";
import { chainState, rowMatchesRecord, verdictRows } from "../src/model/present.js";
import { timelineFromReceipts } from "../src/model/timeline.js";

const repo = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const bin = join(repo, "gatepass-verify/bin/gatepass-verify.js");

interface ExpectedCase {
  file: string;
  now?: string;
  key?: string[];
  verdicts: string[];
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function optionsFor(item: ExpectedCase): VerifyOptions {
  const options: VerifyOptions = {};
  if (item.now) options.now = new Date(item.now);
  if (item.key) {
    const keys: Record<string, string> = {};
    for (const pair of item.key) {
      const eq = pair.indexOf("=");
      keys[pair.slice(0, eq)] = readFileSync(join(repo, "gatepass-verify", pair.slice(eq + 1)), "utf8");
    }
    options.keys = keys;
  }
  return options;
}

describe("UI verdicts match the command", () => {
  const expected = readJson(join(repo, "gatepass-verify/fixtures/expected.json")) as { cases: ExpectedCase[] };
  for (const item of expected.cases) {
    it(item.file, () => {
      const pkg = join(repo, "gatepass-verify");
      const bytes = readFileSync(join(pkg, item.file));
      const options = optionsFor(item);
      const library = verify(bytes, options);
      const rows = verdictRows(library);
      assert.equal(rows.length, library.records.length);
      library.records.forEach((record, index) => {
        const row = rows[index];
        assert.ok(row);
        assert.equal(rowMatchesRecord(row, record), true);
        assert.equal(row.label, VERDICT_LABELS[record.verdict]);
      });
      const args = [bin, item.file, "--json"];
      if (item.now) args.push("--now", item.now);
      for (const key of item.key ?? []) args.push("--key", key);
      const child = spawnSync(process.execPath, args, { cwd: pkg, encoding: "utf8" });
      const cli = JSON.parse(child.stdout) as VerifyResult;
      assert.deepEqual(
        rows.map((row) => row.verdict),
        cli.records.map((record) => record.verdict),
      );
      assert.deepEqual(
        rows.map((row) => row.label),
        cli.records.map((record) => record.label),
      );
    });
  }
});

describe("timeline statuses", () => {
  const keelNow = "2026-06-01T00:00:00Z";
  const cases: Array<{ file: string; now: string; status: string; index: number }> = [
    { file: "gatepass-verify/fixtures/haps/valid.json", now: "2026-01-09T00:01:00Z", status: "approved", index: 0 },
    { file: "gatepass-verify/fixtures/haps/expired.json", now: "2026-01-09T00:03:00Z", status: "expired", index: 0 },
    { file: "gatepass-verify/fixtures/keel/pending.json", now: keelNow, status: "pending", index: 0 },
    { file: "gatepass-verify/fixtures/keel/denied.json", now: keelNow, status: "denied", index: 0 },
    { file: "gatepass-verify/fixtures/keel/narrow.json", now: keelNow, status: "approved", index: 1 },
    { file: "gatepass-verify/fixtures/keel/widened.json", now: keelNow, status: "widened", index: 1 },
    { file: "gatepass-verify/fixtures/keel/revoked-parent.json", now: keelNow, status: "revoked", index: 1 },
    { file: "gatepass-verify/fixtures/keel/tampered-binding.json", now: keelNow, status: "tampered", index: 1 },
    { file: "gatepass-verify/fixtures/keel/expired.json", now: keelNow, status: "expired", index: 0 },
    { file: "gatepass-verify/fixtures/action/published/002-blocked.json", now: keelNow, status: "denied", index: 0 },
    { file: "gatepass-verify/fixtures/action/published/001-allowed.json", now: keelNow, status: "approved", index: 0 },
  ];
  for (const item of cases) {
    it(`${item.file} is ${item.status}`, () => {
      const cards = timelineFromReceipts([
        { id: item.file, raw: readJson(join(repo, item.file)), now: item.now },
      ]);
      const card = cards[item.index];
      assert.ok(card);
      assert.equal(card.status, item.status);
      assert.equal(card.statusLabel.length > 0, true);
      assert.equal(card.who.length > 0, true);
      assert.equal(card.args.length > 0, true);
    });
  }
});

describe("mandate tree", () => {
  it("flags a widened child and keeps the parent", () => {
    const roots = mandateFromBundle(
      readJson(join(repo, "gatepass-verify/fixtures/keel/widened.json")),
      "2026-06-01T00:00:00Z",
    );
    assert.equal(roots.length, 1);
    assert.equal(roots[0]?.relation, "root");
    assert.equal(roots[0]?.children[0]?.relation, "widened");
    assert.equal(roots[0]?.children[0]?.statusLabel, "Widened beyond mandate");
    assert.equal(roots[0]?.revoked, false);
  });

  it("shows revocation on the parent and the child", () => {
    const roots = mandateFromBundle(
      readJson(join(repo, "gatepass-verify/fixtures/keel/revoked-parent.json")),
      "2026-06-01T00:00:00Z",
    );
    assert.equal(roots[0]?.revoked, true);
    assert.equal(roots[0]?.cascade, false);
    assert.equal(roots[0]?.children[0]?.revoked, true);
    assert.equal(roots[0]?.children[0]?.cascade, true);
    assert.equal(roots[0]?.children[0]?.statusLabel, "Revoked with parent");
  });

  it("marks a narrow child as narrower", () => {
    const roots = mandateFromBundle(
      readJson(join(repo, "gatepass-verify/fixtures/keel/narrow.json")),
      "2026-06-01T00:00:00Z",
    );
    assert.equal(roots[0]?.children[0]?.relation, "narrower");
    assert.equal(roots[0]?.children[0]?.relationLabel, "Narrower than parent");
  });
});

describe("chain wording", () => {
  it("says the sample flight log is intact and a keel file has no chain", () => {
    const flight = readFileSync(join(repo, "gatepass-verify/fixtures/afr/published/flight.jsonl"));
    const key = readFileSync(join(repo, "gatepass-verify/fixtures/afr/published/signing.pub"), "utf8");
    const intact = chainState(verify(flight, { keys: { afr: key } }));
    assert.equal(intact.state, "intact");
    assert.equal(intact.label, "Signature chain intact");
    const broken = chainState(
      verify(readFileSync(join(repo, "gatepass-verify/fixtures/afr/published/flight-tampered.jsonl")), {
        keys: { afr: key },
      }),
    );
    assert.equal(broken.state, "broken");
    const none = chainState(
      verify(readFileSync(join(repo, "gatepass-verify/fixtures/keel/narrow.json")), {
        now: new Date("2026-06-01T00:00:00Z"),
      }),
    );
    assert.equal(none.state, "none");
    assert.equal(none.label, "No hash chain in this format");
  });
});
