import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { goldenVerifyUrl } from "../../verify/src/sample.js";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

test("the apex site publishes dist, the waitlist function, and the sample clip", () => {
  const toml = read("netlify.toml");
  assert.match(toml, /publish = "dist"/);
  assert.match(toml, /npm run build -w @gatepass\/www/);
  assert.match(toml, /\/api\/waitlist/);
  assert.match(toml, /GATEPASS_WAITLIST_BANNER = "sample"/);
  assert.equal(/\bdemo\b/i.test(toml), false);
  assert.match(toml, /signup\/netlify\/functions/);
  const landing = read("src/landing.ts");
  assert.match(landing, /Every agent action, with a verifiable receipt/);
  assert.match(landing, /Receipt everything\. Interrupt rarely/);
  assert.equal(landing.split("See a real record").length - 1, 2);
  assert.match(landing, /GOLDEN_VERIFY_URL/);
  assert.match(landing, /https:\/\/signup\.usegatepass\.com/);
  assert.match(landing, /Tamper it/);
  assert.match(landing, /npx gatepass-verify receipt\.json/);
  assert.match(landing, /What you approved is what ran/);
  assert.equal(/\bdemo\b/i.test(landing), false);
  assert.equal(/\bmars\b/i.test(landing), false);
  assert.match(landing, /prefers-reduced-motion/);
  assert.equal(landing.includes("passkey_stub"), false);
  assert.equal(GOLDEN_VERIFY_URL, goldenVerifyUrl());
  assert.match(GOLDEN_VERIFY_URL, /https:\/\/verify\.usegatepass\.com\/#gp=eyJ2Ijox/);
});

test("public copy stays inside the honest claim list", () => {
  const blob = [
    "src/landing.ts",
    "src/trust.ts",
    "src/chrome.ts",
    "index.html",
    "trust/index.html",
    "../verify/src/main.ts",
    "../signup/src/main.ts",
    "../signup/src/pricing.ts",
    "../signup/src/partners.ts",
    "src/pages/early-access.ts",
    "early-access/index.html",
  ]
    .map(read)
    .join("\n")
    .toLowerCase();
  for (const banned of [
    "compliant",
    "revenue",
    "thousands",
    "submit_ready",
    "loi",
    "pilot",
    "npx @gatepass/verifier",
    "passkey_stub",
    "webauthn",
    "/workspace",
    "o-1a",
    "accelerator",
    "porkbun",
    "trusted by",
    "demo bd",
  ]) {
    assert.equal(blob.includes(banned), false, banned);
  }
  assert.equal(/\bdemo\b/.test(blob), false);
  assert.equal(/\bdemo\b/i.test(read("../../docs/SPEC.md")), false);
  assert.equal(/\barr\b/.test(blob), false);
  assert.equal(blob.includes("mars.usegatepass.com"), false);
  assert.equal(/\bmars\b/.test(blob), false);
  assert.match(blob, /no wire/);
  assert.match(blob, /not a certification/);
  assert.match(read("netlify.toml"), /from = "\/mars\/"/);
  assert.match(read("netlify.toml"), /to = "\/"/);
  assert.match(read("netlify.toml"), /script-src 'self'/);
  assert.equal(read("netlify.toml").includes("unsafe-inline"), false);
});

test("early access prices are labeled as hypotheses", () => {
  const copy = [read("../signup/src/pricing.ts"), read("src/pages/early-access.ts"), read("src/landing.ts")].join("\n");
  assert.match(copy, /Hypothesis/);
  assert.match(copy, /\$99/);
  assert.match(copy, /\$1,000/);
  assert.match(copy, /designed to support recordkeeping/);
  assert.equal(copy.toLowerCase().includes("compliant"), false);
  assert.equal(copy.includes("\u2014"), false);
  assert.equal(read("../signup/src/pricing.ts").toLowerCase().includes("demo"), false);
  assert.match(read("vite.config.ts"), /early-access\/index\.html/);
  assert.match(read("netlify.toml"), /\/early-access/);
  const page = read("../signup/src/main.ts");
  assert.match(page, /Role/);
  assert.match(page, /Agent stack/);
  assert.match(page, /Actions per day/);
  assert.match(page, /No mail provider is configured/);
  assert.match(page, /DESIGN_PARTNER_PLACEHOLDER_URL/);
  assert.match(page, /product: "gatepass"/);
});

test("directory badges are in the raw home page once", () => {
  const html = read("index.html");
  const list = [
    '<a href="https://thedevtoolslist.com/product/gatepass?ref=badge" rel="dofollow">',
    '  <img src="https://thedevtoolslist.com/badge/gatepass.svg" alt="Featured on TheDevToolsList" width="182" height="46">',
    "</a>",
  ].join("\n");
  const dir = [
    '<a href="https://thedevtoolsdir.com/product/gatepass?ref=badge" rel="dofollow">',
    '  <img src="https://thedevtoolsdir.com/badge/gatepass.svg" alt="Featured on TheDevToolsDir" width="182" height="46">',
    "</a>",
  ].join("\n");
  assert.equal(html.includes(list), true);
  assert.equal(html.includes(dir), true);
  assert.equal(html.split("thedevtoolslist.com/product/gatepass?ref=badge").length - 1, 1);
  assert.equal(html.split("thedevtoolsdir.com/product/gatepass?ref=badge").length - 1, 1);
  assert.equal(html.includes("display:none"), false);
  assert.equal(html.includes("display: none"), false);
  for (const path of ["src/chrome.ts", "src/landing.ts", "src/site.css"]) {
    const source = read(path);
    assert.equal(source.includes("thedevtoolslist.com"), false, path);
    assert.equal(source.includes("thedevtoolsdir.com"), false, path);
  }
});

test("record of trust tokens are the ones on the page", () => {
  const css = readFileSync(new URL("../../packages/ui/src/brand.css", root), "utf8").toLowerCase();
  for (const token of ["#0e6e77", "#0a0e17", "#5b4bc4", "#a99bff", "#2ec4cf", "#00704f", "#a94400", "#9b3f78", "#475467"]) {
    assert.match(css, new RegExp(token));
  }
  assert.equal(css.includes("cyan"), false);
});
