import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { payloadFromHash } from "../../../apps/verify/src/share.ts";
import { quickstartText } from "../src/quickstart.ts";

test("the first run approves a Sample refund, denies another, and holds the Valid record", () => {
  const run = quickstartText("2026-11-09T15:00:00.000Z");
  assert.equal(run.ok, true);
  assert.match(run.text, /Sample refund/);
  assert.match(run.text, /Nothing was sent/);
  assert.match(run.text, /exact arguments/);
  assert.match(run.text, /The Sample refund server was not called/);
  assert.match(run.text, /Revoked/);
  assert.match(run.text, /Next: npx gatepass-mcp config/);
  assert.equal(run.text.includes("\u2014"), false);
  assert.doesNotMatch(run.text, /\bdemo\b/i);

  const links = [...run.text.matchAll(/https:\/\/verify\.usegatepass\.com\/#gp=[A-Za-z0-9_-]+/g)].map((match) => match[0]);
  assert.equal(links.length, 1);
  const held = JSON.parse(payloadFromHash(new URL(links[0] ?? "").hash) ?? "null") as { result?: string; revokeStatus?: string; tool?: string };
  assert.equal(verifyDecisionRecord(held).ok, true);
  assert.equal(held.tool, "issue_refund");
  assert.equal(held.result, "revoked");
  assert.equal(held.revokeStatus, "revoked");
});
