import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { goldenVerifyUrl } from "../../verify/src/sample.js";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

test("the apex site publishes dist, the waitlist function, and the walkthrough clip", () => {
  const toml = read("netlify.toml");
  assert.match(toml, /publish = "dist"/);
  assert.match(toml, /npm run build -w @gatepass\/www/);
  assert.match(toml, /\/api\/waitlist/);
  assert.match(toml, /GATEPASS_WAITLIST_BANNER = "demo"/);
  assert.match(toml, /signup\/netlify\/functions/);
  const landing = read("src/landing.ts");
  assert.match(landing, /Every agent action, with a verifiable receipt/);
  assert.match(landing, /Receipt everything\. Interrupt rarely/);
  assert.equal(landing.split("See a real record").length - 1, 2);
  assert.match(landing, /GOLDEN_VERIFY_URL/);
  assert.match(landing, /https:\/\/signup\.usegatepass\.com/);
  assert.match(landing, /Tamper it/);
  assert.match(landing, /gatepass-mars-walkthrough\.mp4/);
  assert.match(landing, /\/walkthrough\/walkthrough\.mp4/);
  assert.match(landing, /prefers-reduced-motion/);
  assert.equal(landing.includes("passkey_stub"), false);
  assert.equal(GOLDEN_VERIFY_URL, goldenVerifyUrl());
  assert.match(GOLDEN_VERIFY_URL, /https:\/\/verify\.usegatepass\.com\/#gp=eyJ2Ijox/);
});

test("public copy stays inside the honest claim list", () => {
  const blob = [
    "src/landing.ts",
    "src/mars.ts",
    "src/trust.ts",
    "src/chrome.ts",
    "index.html",
    "mars/index.html",
    "trust/index.html",
    "public/walkthrough/captions.vtt",
    "../verify/src/main.ts",
    "../signup/src/main.ts",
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
  assert.equal(/\barr\b/.test(blob), false);
  assert.equal(blob.includes("mars.usegatepass.com"), false);
  assert.match(blob, /no wire/);
  assert.match(blob, /not a certification/);
  assert.match(read("src/mars.ts"), /no heal|does not run/i);
});

test("record of trust tokens are the ones on the page", () => {
  const css = readFileSync(new URL("../../packages/ui/src/brand.css", root), "utf8").toLowerCase();
  for (const token of ["#0e6e77", "#0a0e17", "#5b4bc4", "#a99bff", "#2ec4cf", "#00704f", "#a94400", "#9b3f78", "#475467"]) {
    assert.match(css, new RegExp(token));
  }
  assert.equal(css.includes("cyan"), false);
});
