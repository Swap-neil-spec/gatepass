import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const files = ["../public/_headers", "../../verify/public/_headers", "../../signup/public/_headers"];

test("each public app ships the same Cloudflare header policy", () => {
  for (const file of files) {
    const text = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(text, /Content-Security-Policy:/);
    assert.match(text, /script-src 'self'/);
    assert.match(text, /frame-ancestors 'none'/);
    assert.match(text, /Strict-Transport-Security: max-age=31536000; includeSubDomains/);
    assert.match(text, /X-Content-Type-Options: nosniff/);
    assert.match(text, /Referrer-Policy: no-referrer/);
    assert.match(text, /Permissions-Policy:/);
    assert.match(text, /publickey-credentials=\(self\)/);
    assert.equal(text.includes("unsafe-inline"), false);
  }
});

test("theme setup is an external script", () => {
  const pages = ["../index.html", "../../verify/index.html", "../../signup/index.html"];
  for (const file of pages) {
    const text = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(text, /src="\/theme-init\.js"/);
    assert.equal(text.includes("localStorage.getItem"), false);
  }
});
