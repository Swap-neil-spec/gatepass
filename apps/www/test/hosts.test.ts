import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";

const root = new URL("..", import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

test("apex build stages the verify and signup apps for subdomain hosts", () => {
  const pkg = read("package.json");
  const toml = read("netlify.toml");
  const edge = read("netlify/edge-functions/host-router.js");
  const stage = read("scripts/stage-hosts.mjs");
  assert.match(pkg, /stage-hosts\.mjs/);
  assert.match(stage, /@gatepass\/verify/);
  assert.match(stage, /@gatepass\/signup/);
  assert.match(stage, /dist\/_hosts\/verify/);
  assert.match(stage, /dist\/_hosts\/signup/);
  assert.match(toml, /function = "host-router"/);
  assert.doesNotMatch(toml, /from = "https:\/\/verify\.usegatepass\.com\/\*"/);
  assert.doesNotMatch(toml, /to = "\/_hosts\/verify\/:splat"/);
  assert.doesNotMatch(toml, /from = "https:\/\/signup\.usegatepass\.com\/\*"/);
  assert.doesNotMatch(toml, /to = "\/_hosts\/signup\/:splat"/);
  assert.doesNotMatch(toml, /from = "https:\/\/signup\.usegatepass\.com\/api\/waitlist"/);
  assert.match(toml, /Content-Security-Policy/);
  assert.match(edge, /verify\.usegatepass\.com/);
  assert.match(edge, /signup\.usegatepass\.com/);
  assert.match(edge, /\/_hosts\/verify/);
  assert.match(edge, /\/mint/);
  assert.match(edge, /valid\|tampered\|revoked\|rejected/);
});

test("staged host apps exist after a production build", () => {
  const verify = new URL("dist/_hosts/verify/index.html", root);
  const share = new URL("dist/_hosts/verify/s/valid/index.html", root);
  const signup = new URL("dist/_hosts/signup/index.html", root);
  const mint = new URL("dist/_hosts/signup/mint/index.html", root);
  if (!existsSync(verify)) return;
  assert.equal(existsSync(share), true);
  assert.equal(existsSync(signup), true);
  assert.equal(existsSync(mint), true);
  assert.match(readFileSync(verify, "utf8"), /data-theme="light"/);
  assert.match(readFileSync(signup, "utf8"), /data-theme="light"/);
});
