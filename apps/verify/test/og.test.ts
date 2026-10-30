import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OG_CARDS } from "../src/og-copy.js";

const root = new URL("..", import.meta.url);

test("each verdict has an unfurl image and a page without the hash", () => {
  const main = readFileSync(new URL("src/main.ts", root), "utf8");
  assert.match(main, /\/s\/\$\{slug\}\//);
  assert.match(main, /modeFromPath/);
  for (const slug of ["valid", "tampered", "revoked", "rejected", "record"] as const) {
    const png = readFileSync(new URL(`public/og/${slug}.png`, root));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    const card = OG_CARDS[slug];
    const copy = `${card.title}\n${card.description}\n${card.word}\n${card.lines.join("\n")}`;
    assert.equal(copy.includes("\u2014"), false, slug);
    assert.equal(copy.toLowerCase().includes("demo"), false, slug);
    assert.equal(copy.toLowerCase().includes("compliant"), false, slug);
    if (slug === "record") continue;
    const html = readFileSync(new URL(`s/${slug}/index.html`, root), "utf8");
    assert.match(html, new RegExp(`property="og:image" content="/og/${slug}.png"`));
    assert.match(html, new RegExp(`content="${card.title.replaceAll(".", "\\.")}"`));
    assert.equal(html.includes("og:url"), false);
    assert.equal(html.toLowerCase().includes("demo"), false);
    assert.equal(html.toLowerCase().includes("compliant"), false);
    assert.equal(html.includes("\u2014"), false);
  }
  const index = readFileSync(new URL("index.html", root), "utf8");
  assert.match(index, /property="og:image" content="\/og\/record.png"/);
  assert.equal(index.includes("og:url"), false);
});
