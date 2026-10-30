import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { verifyDecisionRecord } from "@gatepass/kit";
import { goldenVerifyUrl, sampleDecisionJson, VERIFY_ORIGIN } from "../src/sample.js";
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

test("the issue control does not point at the spec", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  const start = source.indexOf("function issueCta");
  const end = source.indexOf("function emptyPaste");
  assert.ok(start >= 0 && end > start);
  const cta = source.slice(start, end);
  assert.match(cta, /signupHref\(import\.meta\.env\.GATEPASS_SIGNUP_URL\)/);
  assert.match(cta, /id: "issue-own"/);
  assert.match(cta, /Issue your own Decision Record/);
  assert.equal(cta.includes("/SPEC.md"), false);
});
