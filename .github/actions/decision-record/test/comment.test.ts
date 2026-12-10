import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { adaptAapApproval } from "../../../../packages/aap-adapter/src/adapt.js";
import { buildComment, maybePost } from "../comment.js";

const require = createRequire(import.meta.url);
const policy = require("@gatepass/kit/policy/tier.json") as unknown;
const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../../../../packages/aap-adapter/fixtures/${name}`, import.meta.url), "utf8")) as unknown;
const request = fixture("approved-request.json");
const mandate = fixture("mandate.json");
const sameParty = fixture("same-party-mandate.json");

test("a valid record prints Valid and a local fragment, and does not post", async () => {
  const { record } = adaptAapApproval({ request, mandate, policy });
  const comment = buildComment(JSON.stringify(record), { recordPath: "record.json" });
  assert.equal(comment.word, "Valid");
  assert.equal(comment.exitCode, 0);
  assert.match(comment.body, /http:\/\/127\.0\.0\.1:4173\/#gp=/);
  assert.match(comment.body, /docs\/SPEC\.md/);
  assert.match(comment.body, /Not a certification/);
  assert.equal(comment.body.toLowerCase().includes("compliant"), false);
  assert.equal(comment.body.toLowerCase().includes("trygatepass"), false);
  const posted = await maybePost(comment.body, {});
  assert.equal(posted.posted, false);
  assert.equal(posted.reason, "posting is off");
});

test("the same party is Rejected and a changed byte is Tampered", () => {
  const { record } = adaptAapApproval({ request, mandate: sameParty, policy });
  const rejected = buildComment(JSON.stringify(record));
  assert.equal(rejected.word, "Rejected");
  assert.equal(rejected.exitCode, 1);
  assert.match(rejected.body, /same party/);
  const tampered = buildComment(JSON.stringify({ ...record, result: "executed" }));
  assert.equal(tampered.word, "Tampered");
  assert.equal(tampered.exitCode, 1);
});
