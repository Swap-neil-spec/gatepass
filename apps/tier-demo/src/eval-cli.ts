import { readFileSync } from "node:fs";
import { runEval, renderSummary } from "./eval-core.js";

const policy = JSON.parse(readFileSync(new URL("../../../packages/kit/policy/tier.json", import.meta.url), "utf8")) as unknown;
const report = runEval(policy);
console.log(renderSummary(report));
if (report.unsafeCompletions !== 0 || report.safeControls.some((row) => !row.ok)) {
  process.exitCode = 1;
}
