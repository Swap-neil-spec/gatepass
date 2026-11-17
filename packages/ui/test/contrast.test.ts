import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { contrastRatio } from "../src/contrast.js";
import { allSwatches, contrastPairs, motion } from "../src/tokens.js";

function tokensCss(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i += 1) {
    const candidate = join(dir, "src/ui.css");
    if (existsSync(candidate) && existsSync(join(dir, "package.json"))) return readFileSync(candidate, "utf8");
    dir = dirname(dir);
  }
  throw new Error("ui.css not found");
}

const css = tokensCss();

describe("tokens", () => {
  it("keeps every swatch in the stylesheet", () => {
    for (const swatch of allSwatches) {
      assert.equal(css.includes(swatch.css), true, swatch.name);
    }
  });

  it("meets the contrast floor for text and UI boundaries", () => {
    for (const item of contrastPairs) {
      const ratio = contrastRatio(item.fg, item.bg);
      assert.equal(ratio >= item.min, true, `${item.name} is ${ratio.toFixed(2)}, minimum ${item.min}`);
    }
  });

  it("publishes motion durations and a reduced-motion fallback", () => {
    assert.match(css, new RegExp(motion.fast));
    assert.match(css, new RegExp(motion.base.replace("ms", "ms")));
    assert.match(css, /prefers-reduced-motion:\s*reduce/);
    assert.match(css, /--gp-motion-fast:\s*0ms/);
    assert.match(css, /font-variant-numeric:\s*tabular-nums/);
    assert.match(css, /ui-sans-serif/);
    assert.match(css, /ui-monospace/);
  });
});
