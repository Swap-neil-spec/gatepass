import assert from "node:assert/strict";
import test from "node:test";
import { parseJsonStrict } from "../src/parse.js";

test("duplicate object keys are refused before a value is returned", () => {
  assert.throws(() => parseJsonStrict('{"amount":"250.00","amount":"250.01"}'), /duplicate_key/);
  assert.throws(() => parseJsonStrict('{"a":1,"\\u0061":2}'), /duplicate_key/);
  assert.throws(() => parseJsonStrict('{"outer":{"k":1,"k":2}}'), /duplicate_key/);
});

test("unique keys parse to the same value JSON.parse would return", () => {
  assert.deepEqual(parseJsonStrict('{"amount":"250.00","currency":"USD"}'), { amount: "250.00", currency: "USD" });
});
