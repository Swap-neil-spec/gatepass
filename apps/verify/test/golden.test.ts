import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { GOLDEN_VERIFY_URL } from "../src/golden-url.js";
import { goldenVerifyUrl, sampleDecisionJson, sharedRevokedDecision, sharedTamperedDecision, VERIFY_ORIGIN } from "../src/sample.js";
import { payloadFromHash } from "../src/share.js";
import { SIGNUP_PROD, signupHref } from "../src/signup-url.js";

test("the issue link defaults to signup and can be overridden", () => {
  assert.equal(signupHref(undefined), SIGNUP_PROD);
  assert.equal(signupHref("  "), SIGNUP_PROD);
  assert.equal(signupHref(" https://signup.example/join "), "https://signup.example/join");
  assert.equal(SIGNUP_PROD, "https://signup.usegatepass.com");
});

test("the sample decision share link opens Valid with no tab click", () => {
  const url = goldenVerifyUrl();
  assert.equal(url.startsWith(`${VERIFY_ORIGIN}/#gp=`), true);
  const decoded = payloadFromHash(url.slice(url.indexOf("#")));
  assert.equal(decoded, sampleDecisionJson());
  const check = verifyDecisionRecord(JSON.parse(decoded ?? "null"));
  assert.equal(check.ok, true);
  assert.equal(check.errors.length, 0);
  assert.equal(check.record?.synthetic, true);
  assert.equal(check.record?.revokeStatus, "active");
  assert.equal(check.record?.id, "dr_sample_acat");
  assert.equal(check.callable, true);
});

test("the deploy note carries the same golden link", () => {
  const doc = readFileSync(new URL("../../../docs/DEPLOY.md", import.meta.url), "utf8");
  assert.equal(doc.includes(goldenVerifyUrl()), true);
});

test("the pinned check link matches the signed sample", () => {
  assert.equal(GOLDEN_VERIFY_URL, goldenVerifyUrl());
});

test("revoked keeps the signature and drops the authority", () => {
  const check = verifyDecisionRecord(sharedRevokedDecision());
  assert.equal(check.ok, true);
  assert.equal(check.record?.revokeStatus, "revoked");
  assert.equal(check.callable, false);
  const tampered = verifyDecisionRecord(sharedTamperedDecision());
  assert.equal(tampered.ok, false);
  assert.equal(tampered.record, null);
});

test("the check page labels the sample playbook without saying demo", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(source, /publicPlaybook\(record\.playbookId, record\.playbookVersion\)/);
  assert.match(source, /id === "pb_demo_bd_ops" \? `Synthetic sample \$\{version\}`/);
  const shown = source.slice(source.indexOf("function decisionCard"), source.indexOf("function receiptCard"));
  assert.equal(/\bdemo\b/i.test(shown), false);
  assert.equal(shown.includes("\u2014"), false);
});

test("the issue control opens signup from the check", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const start = source.indexOf("function issueCta");
  const end = source.indexOf("function emptyPaste");
  assert.ok(start >= 0 && end > start);
  const cta = source.slice(start, end);
  assert.match(cta, /signupHref\(import\.meta\.env\.GATEPASS_SIGNUP_URL, "verify", "mint"\)/);
  assert.match(cta, /id: "issue-own"/);
  assert.match(cta, /Issue your own Decision Record/);
  assert.equal(cta.includes("/SPEC.md"), false);
  assert.equal(signupHref(undefined, "verify"), `${SIGNUP_PROD}/?from=verify`);
  assert.equal(signupHref(undefined, "verify", "mint"), `${SIGNUP_PROD}/mint/?from=verify`);
});
