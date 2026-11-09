import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { payloadFromHash } from "../../../apps/verify/src/share.ts";
import { quickstartText } from "../src/quickstart.ts";

test("the first run approves a Sample refund, denies another, and holds the Valid record", () => {
  const run = quickstartText("2026-11-09T15:00:00.000Z");
  assert.equal(run.ok, true);
  assert.match(run.text, /Sample data/);
  assert.match(run.text, /1\. Challenge/);
  assert.match(run.text, /was not run/);
  assert.match(run.text, /2\. Approve/);
  assert.match(run.text, /Sample refund/);
  assert.match(run.text, /Nothing was sent/);
  assert.match(run.text, /3\. Deny/);
  assert.match(run.text, /The Sample refund server was not called/);
  assert.match(run.text, /4\. Hold/);
  assert.equal(run.text.includes("\u2014"), false);
  assert.doesNotMatch(run.text, /\bdemo\b/i);

  const links = [...run.text.matchAll(/https:\/\/verify\.usegatepass\.com\/#gp=[A-Za-z0-9_-]+/g)].map((match) => match[0]);
  assert.equal(links.length >= 2, true);
  const records = links.map((link) => JSON.parse(payloadFromHash(new URL(link).hash) ?? "null") as { result?: string; revokeStatus?: string; tool?: string });
  const approved = records.find((record) => record.result === "would_have_sent");
  const held = records.find((record) => record.revokeStatus === "revoked");
  assert.equal(verifyDecisionRecord(approved).ok, true);
  assert.equal(approved?.tool, "issue_refund");
  assert.equal(verifyDecisionRecord(held).ok, true);
  assert.equal(held?.revokeStatus, "revoked");
});
