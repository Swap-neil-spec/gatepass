import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeShareToken, encodeShareToken, payloadFromHash, shareUrl } from "../src/share.js";

test("a share link round-trips the record and stays on the current origin", () => {
  const record = JSON.stringify({ kind: "gatepass.decision", id: "dr_self_party", note: "requester = approver" });
  const url = shareUrl("http://127.0.0.1:4173", "/", record);
  assert.equal(url.startsWith("http://127.0.0.1:4173/#gp="), true);
  const hash = url.slice(url.indexOf("#"));
  assert.equal(payloadFromHash(hash), record);
  assert.equal(shareUrl("https://verify.example", "/check", null), "https://verify.example/check");
});

test("a share token rejects an empty or oversized payload", () => {
  assert.equal(encodeShareToken(""), null);
  assert.equal(encodeShareToken("x".repeat(12001)), null);
  assert.equal(decodeShareToken("%%%"), null);
  const token = encodeShareToken('{"ok":true}');
  assert.ok(token);
  assert.equal(decodeShareToken(token), '{"ok":true}');
});
