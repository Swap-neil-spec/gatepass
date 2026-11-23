import assert from "node:assert/strict";
import { test } from "node:test";
import { commitmentFailures, simpleChainFailures, unicodeDigest } from "../src/check.js";

test("unicode payloads are not normalized before the digest", () => {
  const nfc = "850f7dc43910ff890f8879c0ed26fe697c93a067ad93a7d50f466a7028a9bf4e";
  const nfd = "81ef060bcd98adc7824eb5c1ada83c32491b16018e11e79f00ab9d09e04b015a";
  assert.equal(unicodeDigest("Y2Fmw6k="), nfc);
  assert.equal(unicodeDigest("Y2FmZcyB"), nfd);
  assert.notEqual(unicodeDigest("Y2FmZcyB"), nfc);
});

test("a one-entry chain must close from the zero digest", () => {
  const entry = {
    canonical_bytes: "eyJ2ZWN0b3IiOiJjaGFpbi1zaW5nbGUtZW50cnktdmFsaWQiLCJlbnRyeSI6MCwibm90ZSI6ImFlci0xIHNlY3Rpb24gNyBjaGFpbiB2ZWN0b3IifQ==",
    prev_digest: "0".repeat(64),
    close: true,
  };
  assert.deepEqual(simpleChainFailures([entry]), []);
  assert.ok(simpleChainFailures([{ ...entry, close: false }]).some((failure) => failure.includes("close")));
});

test("a decimal entry_count in the raw file is not an integer after JSON.parse", () => {
  const timeline = [
    {
      canonical_bytes: "eyJqb2IiOiJqb2ItN2ExZiIsImVudHJ5IjowLCJ0YWciOiJyIn0=",
      prev_digest: "0".repeat(64),
      id: "r-job-7a1f-0",
      seq: 1,
      job_id: "job-7a1f",
      tool: "price_lookup",
      provenance_class: "LOGGED BY AGENT",
      close: true,
    },
  ];
  const failures = commitmentFailures(
    timeline,
    {
      job_id: "job-7a1f",
      final_entry_digest: "0".repeat(64),
      entry_count: 5,
      published_at: "2026-10-01T18:30:00Z",
    },
    '"name": "x-entry-count-float" "entry_count": 5.0',
  );
  assert.ok(failures.some((failure) => failure.includes("not an integer")));
});
