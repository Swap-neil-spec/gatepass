import assert from "node:assert/strict";
import { test } from "node:test";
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
