import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { recordEvent } from "../server/events.js";

test("an event is one line and unknown names are refused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gp-events-"));
  const file = join(dir, "events.jsonl");
  const bad = await recordEvent({ method: "POST", body: { name: "opened_apex", email: "a@b.c" }, file, env: {} });
  assert.equal(bad.status, 400);
  const ok = await recordEvent({
    method: "POST",
    body: { name: "verified_valid", email: "a@b.c", count: 99 },
    file,
    env: {},
  });
  assert.equal(ok.status, 204);
  const line = JSON.parse(readFileSync(file, "utf8").trim()) as { name: string; email?: string; count?: number };
  assert.equal(line.name, "verified_valid");
  assert.equal(line.email, undefined);
  assert.equal(line.count, undefined);
  const wrong = await recordEvent({ method: "GET", body: { name: "opened" }, file, env: {} });
  assert.equal(wrong.status, 405);
});
