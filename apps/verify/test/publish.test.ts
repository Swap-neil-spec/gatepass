import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("..", import.meta.url);

test("the verify site publishes dist and does not name a domain", () => {
  const toml = readFileSync(new URL("netlify.toml", root), "utf8");
  const redirects = readFileSync(new URL("public/_redirects", root), "utf8");
  const html = readFileSync(new URL("index.html", root), "utf8");
  assert.match(toml, /publish = "dist"/);
  assert.match(toml, /npm run build -w @gatepass\/verify/);
  assert.match(toml, /from = "\/\*"/);
  assert.match(toml, /to = "\/index\.html"/);
  assert.match(toml, /status = 200/);
  assert.match(redirects, /\/\*\s+\/index\.html\s+200/);
  const pages = readFileSync(new URL("wrangler.toml", root), "utf8");
  assert.match(pages, /name = "gatepass-verify"/);
  assert.match(pages, /pages_build_output_dir = "dist"/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /Not a certification/);
  assert.equal(html.includes("og:url"), false);
  assert.equal(html.toLowerCase().includes("trygatepass"), false);
  assert.equal(html.toLowerCase().includes("compliant"), false);
});
