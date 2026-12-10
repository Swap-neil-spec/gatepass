import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSampleChain } from "../src/demo.ts";

const policyUrl = new URL("../policy/tier.json", import.meta.url);
const outUrl = new URL("../fixtures/sample-chain.json", import.meta.url);
const policy = JSON.parse(readFileSync(policyUrl, "utf8")) as unknown;
const sample = buildSampleChain(policy);
mkdirSync(dirname(fileURLToPath(outUrl)), { recursive: true });
writeFileSync(outUrl, `${JSON.stringify(sample, null, 2)}\n`);
console.log(`wrote ${sample.chain.length} receipts, focus ${sample.focusId}`);
