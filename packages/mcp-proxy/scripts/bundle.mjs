import { copyFileSync } from "node:fs";
import { build } from "esbuild";

await build({
  entryPoints: ["src/cli.ts", "src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outdir: "dist",
  external: ["@noble/ed25519", "@noble/hashes", "@noble/hashes/sha256", "@noble/hashes/sha512"],
});

copyFileSync("src/witness-sign.mjs", "dist/witness-sign.mjs");
