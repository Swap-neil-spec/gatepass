import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { goldenVerifyUrl } from "../../verify/src/sample.js";
import { goldenSampleUrl, originFrom, SIGNUP_PROD, VERIFY_PROD } from "../src/hosts.js";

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
  assert.match(landing, /goldenSampleUrl/);
  assert.match(landing, /signupOrigin/);
  assert.match(landing, /Tamper it/);
  assert.match(landing, /\/sample\/sample\.mp4/);
  assert.equal(landing.includes("gatepass-mars-sample.mp4"), false);
  assert.equal(/\bdemo\b/i.test(landing), false);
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
    "src/hosts.ts",
    "src/site.css",
    "index.html",
    "trust/index.html",
    "public/sample/captions.vtt",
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
  assert.equal(/\bmars\b/i.test(blob), false);
  assert.match(blob, /no wire/);
  assert.match(blob, /not a certification/);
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
  assert.match(read("netlify.toml"), /from = "\/mars\/"/);
  assert.match(read("netlify.toml"), /to = "\/"/);
  assert.match(read("public/_redirects"), /\/mars\/\s+\/\s+301/);
  assert.match(read("public/_redirects"), /www\.usegatepass\.com/);
  const pages = read("wrangler.toml");
  assert.match(pages, /name = "gatepass-www"/);
  assert.match(pages, /pages_build_output_dir = "dist"/);
  assert.match(pages, /WAITLIST_STORE = "demo"/);
  assert.equal(pages.includes("c3f41fe5c7fb4ba8b749319f89db7fa9"), false);
  const page = read("../signup/src/main.ts");
  assert.match(page, /Role/);
  assert.match(page, /Agent stack/);
  assert.match(page, /Actions per day/);
  assert.match(page, /No mail provider is configured/);
  assert.match(page, /DESIGN_PARTNER_PLACEHOLDER_URL/);
  assert.match(page, /product: "gatepass"/);
});

test("record of trust tokens are the ones on the page", () => {
  const css = readFileSync(new URL("../../packages/ui/src/brand.css", root), "utf8").toLowerCase();
  for (const token of ["#0e6e77", "#0a0e17", "#5b4bc4", "#a99bff", "#2ec4cf", "#00704f", "#a94400", "#9b3f78", "#475467"]) {
    assert.match(css, new RegExp(token));
  }
  assert.equal(css.includes("cyan"), false);
  assert.equal(/\bmars\b/.test(css), false);
});

test("preview hosts can replace the production origins", () => {
  assert.equal(originFrom(undefined, VERIFY_PROD), VERIFY_PROD);
  assert.equal(originFrom(" https://gatepass-verify.pages.dev/ ", VERIFY_PROD), "https://gatepass-verify.pages.dev");
  assert.equal(SIGNUP_PROD, "https://signup.usegatepass.com");
  const sample = goldenSampleUrl();
  assert.equal(sample.startsWith(`${VERIFY_PROD}/#gp=`), true);
  assert.equal(sample.slice(sample.indexOf("#")), GOLDEN_VERIFY_URL.slice(GOLDEN_VERIFY_URL.indexOf("#")));
  assert.match(read("src/pages/signup.ts"), /signupOrigin\(\)/);
});
