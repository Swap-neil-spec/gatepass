import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { VERIFY_PROD, resolvePublicUrl } from "../src/links.js";

test("production signup points at verify.usegatepass.com", () => {
  assert.equal(VERIFY_PROD, "https://verify.usegatepass.com");
  assert.equal(
    resolvePublicUrl({
      configured: undefined,
      hostname: "signup.usegatepass.com",
      local: "http://127.0.0.1:4173",
      prodDefault: VERIFY_PROD,
    }),
    VERIFY_PROD,
  );
  assert.equal(
    resolvePublicUrl({
      configured: " https://verify.example ",
      hostname: "signup.usegatepass.com",
      local: "http://127.0.0.1:4173",
      prodDefault: VERIFY_PROD,
    }),
    "https://verify.example",
  );
  assert.equal(
    resolvePublicUrl({
      configured: undefined,
      hostname: "127.0.0.1",
      local: "http://127.0.0.1:4173",
      prodDefault: VERIFY_PROD,
    }),
    "http://127.0.0.1:4173",
  );
  assert.equal(
    resolvePublicUrl({
      configured: undefined,
      hostname: "signup.usegatepass.com",
      local: "http://127.0.0.1:4174",
    }),
    null,
  );
});

test("the confirmation step points at the pinned Valid sample", () => {
  const source = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
  assert.match(source, /GOLDEN_VERIFY_URL/);
  assert.match(source, /get\("from"\) === "verify"/);
  assert.match(source, /Check the Valid fixture/);
  assert.match(source, /This page is your confirmation/);
  assert.match(source, /Book a design partner slot/);
  assert.match(GOLDEN_VERIFY_URL, /^https:\/\/verify\.usegatepass\.com\/#gp=/);
});
