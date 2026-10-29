import assert from "node:assert/strict";
import { test } from "node:test";
import { askUrl, caseFromAsk, decodeAsk, parseAsk } from "../src/ask.js";

test("an ask link round-trips on this origin and keeps the signed args plain", () => {
  const ask = parseAsk("acat-9001", "Please approve this status.");
  assert.ok(ask);
  assert.equal(ask.caseRef, "ACAT-9001");
  const url = askUrl("http://localhost:4174", "/", ask);
  assert.equal(url.startsWith("http://localhost:4174/#ask="), true);
  const back = decodeAsk(url.slice(url.indexOf("#")));
  assert.deepEqual(back, ask);
  const item = caseFromAsk(ask);
  assert.equal(item.tool, "send_status");
  assert.equal(item.args.template, "pending_at_clearing");
  assert.equal(JSON.stringify(item.args).includes("Please approve"), false);
  assert.equal(item.summary, "Please approve this status.");
});

test("a bad case ref or a hash that is not an ask is ignored", () => {
  assert.equal(parseAsk("bad case", "ok"), null);
  assert.equal(parseAsk("ACAT-9001", "you should buy this"), null);
  assert.equal(decodeAsk("#gp=abc"), null);
  assert.equal(decodeAsk("#ask=%%%"), null);
});
