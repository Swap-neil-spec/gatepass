import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { goldenVerifyUrl } from "../../verify/src/sample.js";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

test("the apex site publishes dist, the waitlist function, and the fixture clip", () => {
  const toml = read("netlify.toml");
  assert.match(toml, /publish = "dist"/);
  assert.match(toml, /npm run build -w @gatepass\/www/);
  assert.match(toml, /\/api\/waitlist/);
  assert.equal(/\bdemo\b/i.test(toml), false);
  assert.match(toml, /\[functions\]\n  directory = "netlify\/functions"/);
  assert.match(read("netlify/functions/waitlist.ts"), /export \{ handler \} from "\.\.\/\.\.\/\.\.\/signup\/netlify\/functions\/waitlist\.js"/);
  const landing = read("src/landing.ts");
  assert.match(landing, /Check the exact call before it runs/);
  assert.match(landing, /npx gatepass-verify record.json/);
  assert.match(landing, /npx gatepass-verify \(0\.2\.0\) is live on npm/);
  assert.match(landing, /gatepass-mcp/);
  assert.equal(landing.split("npx gatepass-verify (0.2.0) is live on npm").length - 1, 3);
  assert.equal(landing.includes("The package is not on npm"), false);
  assert.equal(landing.includes("Nothing is on npm yet"), false);
  assert.match(landing, /The spec is experimental v0\.1, not an IETF standard/);
  assert.match(landing, /Hosted signing is not for sale on this page/);
  assert.match(landing, /text-link/);
  assert.equal(landing.split("See a real record").length - 1, 2);
  assert.match(landing, /GOLDEN_VERIFY_URL/);
  assert.match(landing, /https:\/\/signup\.usegatepass\.com/);
  assert.match(landing, /Tamper it/);
  assert.match(landing, /Guard refuses/);
  assert.match(landing, /Measured Dec 19, 2026/);
  assert.equal(/\bdemo\b/i.test(landing), false);
  assert.match(landing, /prefers-reduced-motion/);
  assert.equal(landing.includes("passkey_stub"), false);
  assert.equal(GOLDEN_VERIFY_URL, goldenVerifyUrl());
  assert.match(GOLDEN_VERIFY_URL, /https:\/\/verify\.usegatepass\.com\/#gp=eyJ2Ijox/);
});

test("public copy stays inside the honest claim list", () => {
  const blob = [
    "src/landing.ts",
    "src/guard.ts",
    "src/trust.ts",
    "src/chrome.ts",
    "index.html",
    "guard/index.html",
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
  const visible = [...blob.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "").filter((text) => text.includes(" ")).join("\n");
  assert.equal(/\b\u006d\u0061\u0072\u0073\b/i.test(visible), false);
  assert.equal(/\bsample\b/.test(visible.replaceAll("npx gatepass-verify --sample", "")), false);
  assert.equal(/\bdemo\b/.test(visible), false);
  assert.equal(/\bdemo\b/i.test(read("../../docs/SPEC.md")), false);
  assert.equal(/\barr\b/.test(blob), false);
  assert.equal(blob.includes("\u2014"), false);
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
  const page = read("../signup/src/main.ts");
  assert.match(page, /Role/);
  assert.match(page, /Agent stack/);
  assert.match(page, /Actions per day/);
  assert.match(page, /No mail provider is configured/);
  assert.match(page, /DESIGN_PARTNER_PLACEHOLDER_URL/);
  assert.match(page, /product: "gatepass"/);
});

test("precision cryptographic instrument tokens are the ones on the page", () => {
  const css = readFileSync(new URL("../../packages/ui/src/brand.css", root), "utf8").toLowerCase();
  for (const token of ["#07090d", "#0e1218", "#f4f6f9", "#94a3b8", "#64748b", "#0ea5e9", "#38bdf8", "#10b981", "#f43f5e", "#f59e0b", "#f8fafc", "#ffffff", "#0f172a", "#475569", "#0284c7"]) {
    assert.match(css, new RegExp(token));
  }
  assert.match(css, /font-style:\s*normal/);
  assert.match(css, /tabular-nums/);
  assert.match(css, /cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.equal(css.includes("font-style: italic"), false);
});
