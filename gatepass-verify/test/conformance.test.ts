import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { classify, renderTable, runDirectory } from "../src/conformance.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const now = new Date("2026-06-01T00:00:00Z");
const narrow = readFileSync(join(root, "fixtures/keel/narrow.json"));

describe("conformance dispositions", () => {
  it("passes a handled keel vector only when the verdict agrees", () => {
    const item = {
      corpus: "local",
      id: "narrow",
      format: "keel-permit",
      expected: "verified",
      license: "MIT",
      file: "narrow.json",
    };
    assert.equal(classify(item, narrow, now).disposition, "pass");
    assert.equal(classify({ ...item, expected: "unverified" }, narrow, now).disposition, "mismatch");
  });

  it("does not count an unimplemented format as a pass, even when auto-detect recognizes the bytes", () => {
    const foreign = classify(
      {
        corpus: "asqav",
        id: "shape",
        format: "asqav-native",
        expected: "verified",
        license: "Apache-2.0",
        file: "receipt.json",
      },
      Buffer.from('{"payload":{"n":1},"signature":"aa"}\n'),
      now,
    );
    assert.equal(foreign.disposition, "unsupported");
    assert.match(foreign.detail, /not implemented/);

    const falseHit = classify(
      {
        corpus: "asqav",
        id: "keel-bytes",
        format: "asqav-native",
        expected: "verified",
        license: "Apache-2.0",
        file: "receipt.json",
      },
      narrow,
      now,
    );
    assert.equal(falseHit.disposition, "mismatch");
    assert.match(falseHit.detail, /Not a pass/);
  });

  it("leaves a license-unclear vector unchecked", () => {
    const row = classify(
      {
        corpus: "example",
        id: "x",
        format: "keel-permit",
        expected: "verified",
        license: "unclear",
        file: "narrow.json",
      },
      narrow,
      now,
    );
    assert.equal(row.disposition, "license_unclear");
    const table = renderTable([row]);
    assert.match(table, /\| example \| keel-permit \| 1 \| 0 \| 0 \| 0 \| 1 \|/);
  });
});

describe("conformance command", () => {
  it("prints the table and exits 0 when every unimplemented vector is unsupported", () => {
    const dir = mkdtempSync(join(tmpdir(), "gatepass-conformance-"));
    writeFileSync(
      join(dir, "index.json"),
      JSON.stringify({
        items: [
          {
            corpus: "asqav",
            id: "one",
            format: "acta",
            expected: "verified",
            license: "Apache-2.0",
            file: "one.json",
          },
        ],
      }),
    );
    writeFileSync(join(dir, "one.json"), '{"payload":1}\n');
    const reports = runDirectory(dir, now);
    assert.equal(reports[0]?.disposition, "unsupported");
    const result = spawnSync(process.execPath, [join(root, "bin/gatepass-verify.js"), "conformance", "--dir", dir], {
      encoding: "utf8",
    });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /\| asqav \| acta \| 1 \| 0 \| 0 \| 1 \| 0 \|/);
    assert.match(result.stdout, /not a pass/i);
  });
});
