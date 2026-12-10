import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { demoPublicKey, verifyDecisionRecord } from "@gatepass/kit";
import { payloadFromHash } from "../../verify/src/share.js";
import { browserShareUrl, mintBrowserRecord } from "../src/mint-record.js";

test("a browser mint verifies and is not the pinned fixture key", () => {
  const fixed = new Uint8Array(32).fill(7);
  const minted = mintBrowserRecord({
    caseRef: "note-1001",
    tool: "read_case",
    note: "Standing read",
    now: new Date("2026-10-30T15:04:00.000Z"),
    privateKey: fixed,
  });
  assert.equal(minted.record.synthetic, true);
  assert.equal(minted.record.caseRef, "NOTE-1001");
  assert.equal(minted.record.tool, "read_case");
  assert.equal(minted.record.result, "recorded");
  assert.equal(minted.record.namespaceId, "ns_browser");
  assert.notEqual(minted.publicKey, demoPublicKey("auditor"));
  assert.equal(verifyDecisionRecord(minted.record).ok, true);
  const packed = JSON.stringify(minted.record);
  assert.equal(packed.includes(Buffer.from(fixed).toString("hex")), false);
  const url = browserShareUrl(minted.record, "https://verify.usegatepass.com");
  assert.equal(url.startsWith("https://verify.usegatepass.com/#gp="), true);
  const decoded = payloadFromHash(url.slice(url.indexOf("#")));
  assert.equal(verifyDecisionRecord(JSON.parse(decoded ?? "null")).ok, true);

  const fresh = mintBrowserRecord({ caseRef: "DRAFT-9", tool: "draft_status", now: new Date("2026-10-30T15:05:00.000Z") });
  assert.equal(fresh.record.synthetic, true);
  assert.equal(verifyDecisionRecord(fresh.record).ok, true);
  assert.notEqual(fresh.publicKey, minted.publicKey);
});

test("a browser mint rejects a bad case reference", () => {
  assert.throws(() => mintBrowserRecord({ caseRef: "no", tool: "read_case", privateKey: new Uint8Array(32).fill(3) }), /case_ref/);
  assert.throws(
    () => mintBrowserRecord({ caseRef: "NOTE-1001", tool: "read_case", note: "bad \"quote\"", privateKey: new Uint8Array(32).fill(3) }),
    /note/,
  );
});

test("the mint page does not say demo and points at a public test key", () => {
  const page = readFileSync(new URL("../src/mint.ts", import.meta.url), "utf8");
  const html = readFileSync(new URL("../mint/index.html", import.meta.url), "utf8");
  const record = readFileSync(new URL("../src/mint-record.ts", import.meta.url), "utf8");
  const blob = `${page}\n${html}\n${record}`;
  assert.equal(blob.toLowerCase().includes("demo"), false);
  assert.equal(blob.includes("\u2014"), false);
  assert.equal(blob.toLowerCase().includes("compliant"), false);
  assert.match(page, /public test key/);
  assert.match(page, /prefers-reduced-motion/);
  assert.match(readFileSync(new URL("../src/mint.css", import.meta.url), "utf8"), /prefers-reduced-motion/);
  assert.match(readFileSync(new URL("../src/styles.css", import.meta.url), "utf8"), /prefers-reduced-motion/);
  assert.match(page, /does not host production signing keys/);
  assert.match(page, /#gp=/);
});
