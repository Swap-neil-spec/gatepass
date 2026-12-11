import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

test("the apex publish includes Approve, a real 404, and cache rules", () => {
  const pkg = read("package.json");
  const toml = read("netlify.toml");
  const headers = read("public/_headers");
  const missing = read("public/404.html");
  const failed = read("public/500.html");
  assert.match(pkg, /GATEPASS_APPROVE_BASE=\/approve\//);
  assert.match(pkg, /stage-approve\.mjs/);
  assert.match(toml, /NODE_VERSION = "22\.23\.5"/);
  assert.match(toml, /from = "\/approve"/);
  assert.match(toml, /to = "\/404\.html"/);
  assert.match(headers, /publickey-credentials=\(self\)/);
  assert.match(headers, /\/approve\/assets\/\*/);
  assert.match(headers, /max-age=31536000, immutable/);
  assert.match(headers, /\/approve\/sw\.js/);
  assert.match(missing, /This page is not on the site/);
  assert.equal(missing.includes("<script"), false);
  assert.equal(failed.includes("<script"), false);
  assert.match(read("src/landing.ts"), /\/approve\//);
  assert.match(read("src/chrome.ts"), /\/approve\//);
  assert.match(read("signup/index.html"), /mint-jump\.css/);
  assert.equal(read("signup/index.html").includes("<style"), false);
});
