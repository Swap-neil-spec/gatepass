import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

test("the home page is complete with JS disabled", () => {
  const home = read("index.html");
  assert.match(home, /<h1>What you approved<br>is what <span class="ran">ran\.<\/span><\/h1>/);
  assert.match(home, /Every agent action, with a verifiable receipt/);
  assert.match(home, /See a real record/);
  assert.match(home, /npx gatepass-verify receipt\.json/);
  assert.match(home, /Download receipt\.json/);
  assert.match(home, /Tamper it/);
  assert.match(home, /id="live-hash"/);
  assert.match(home, /sha256:8b251ba09b80e54c4aabb8d360ae2b0cabeb2938591cf11e56f03dbc71f2d5b1/);
  assert.match(home, /src="\/theme-init\.js"/);
  assert.equal(home.includes("<script>"), false);
  assert.match(home, /thedevtoolslist\.com\/badge\/gatepass\.svg/);
  assert.match(home, /thedevtoolsdir\.com\/badge\/gatepass\.svg/);
  assert.equal(/<h1[^>]*style=/.test(home), false);
});

test("reduced motion keeps the page visible and still", () => {
  const css = `${read("src/site.css")}\n${read("src/motion.css")}`;
  const block = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(block, /animation:\s*none/);
  assert.match(block, /opacity:\s*1/);
  assert.match(block, /stroke-dashoffset:\s*0/);
  assert.match(read("src/landing.ts"), /prefers-reduced-motion/);
  assert.equal(css.includes("h1.rise"), false);
});
