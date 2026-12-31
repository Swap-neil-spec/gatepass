import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative } from "node:path";
import { jcs, legacyCanonical } from "@gatepass/receipt";

type ClassName = "identical" | "different" | "jcs_only" | "legacy_only" | "rejected_by_both" | "skipped";

interface Row {
  path: string;
  class: ClassName;
  detail?: string;
}

const ROOT = new URL("..", import.meta.url).pathname;
const SKIP_DIR = new Set(["node_modules", ".git", "dist", "coverage", ".vite"]);
const SKIP_FILE = new Set(["package-lock.json"]);

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIR.has(name)) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if ((name.endsWith(".json") || name.endsWith(".jsonl")) && !SKIP_FILE.has(name)) out.push(path);
  }
}

function classify(value: unknown): { class: ClassName; detail?: string } {
  let left: string | null = null;
  let right: string | null = null;
  let leftErr = "";
  let rightErr = "";
  try {
    left = legacyCanonical(value);
  } catch (error) {
    leftErr = error instanceof Error ? error.message : "legacy";
  }
  try {
    right = jcs(value);
  } catch (error) {
    rightErr = error instanceof Error ? error.message : "jcs";
  }
  if (left !== null && right !== null) {
    return left === right ? { class: "identical" } : { class: "different", detail: "bytes differ" };
  }
  if (left === null && right !== null) return { class: "jcs_only", detail: leftErr };
  if (left !== null && right === null) return { class: "legacy_only", detail: rightErr };
  return { class: "rejected_by_both", detail: `${leftErr}; ${rightErr}` };
}

function valuesFromFile(path: string): unknown[] {
  const text = readFileSync(path, "utf8");
  if (path.endsWith(".jsonl")) {
    return text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as unknown);
  }
  return [JSON.parse(text) as unknown];
}

const files: string[] = [];
walk(ROOT, files);
files.sort();

const rows: Row[] = [];
for (const file of files) {
  const rel = relative(ROOT, file);
  if (rel.startsWith("spec/reports/")) continue;
  let values: unknown[];
  try {
    values = valuesFromFile(file);
  } catch {
    rows.push({ path: rel, class: "skipped", detail: "not JSON" });
    continue;
  }
  values.forEach((value, index) => {
    const result = classify(value);
    rows.push({ path: values.length === 1 ? rel : `${rel}#${index}`, ...result });
  });
}

const edge: Array<{ id: string; value: unknown }> = [
  { id: "edge/depth-8", value: nest(8) },
  { id: "edge/depth-9", value: nest(9) },
  { id: "edge/depth-64", value: nest(64) },
  { id: "edge/depth-65", value: nest(65) },
  { id: "edge/lone-surrogate", value: "\uD800" },
  { id: "edge/unicode-key", value: { "\u20ac": 1, a: 2 } },
];
for (const item of edge) {
  rows.push({ path: item.id, ...classify(item.value) });
}

function nest(depth: number): unknown {
  let value: unknown = true;
  for (let i = 0; i < depth; i += 1) value = { n: value };
  return value;
}

const counts = {
  identical: rows.filter((row) => row.class === "identical").length,
  different: rows.filter((row) => row.class === "different").length,
  jcs_only: rows.filter((row) => row.class === "jcs_only").length,
  legacy_only: rows.filter((row) => row.class === "legacy_only").length,
  rejected_by_both: rows.filter((row) => row.class === "rejected_by_both").length,
  skipped: rows.filter((row) => row.class === "skipped").length,
};

const report = {
  generated: "2026-12-19",
  environment: "Node 22, private integration branch, RFC 8785 JCS vs legacy sorted-key form from main",
  legacy: { name: "legacy-sorted-json", depthLimit: 8, loneSurrogates: "accepted" },
  jcs: { name: "jcs", depthLimit: 64, loneSurrogates: "rejected" },
  counts,
  rows,
};

mkdirSync(join(ROOT, "spec/reports"), { recursive: true });
writeFileSync(join(ROOT, "spec/reports/canonical-differential.json"), `${JSON.stringify(report, null, 2)}\n`);

const notable = rows.filter((row) => row.class !== "identical" && row.class !== "skipped");
const md = [
  "# Canonical differential migration report",
  "",
  "Date: 2026-12-19.",
  "Environment: Node 22 on the private integration branch.",
  "Compared: legacy sorted-key canonical JSON from main (`legacy-sorted-json`, depth limit 8) against RFC 8785 JCS (depth limit 64).",
  "",
  "New records use JCS. A record whose bytes differ remains verifiable only through the explicit verifier path labeled `canon: \"legacy-sorted-json\"`. There is no silent fallback.",
  "",
  "## Counts",
  "",
  `| Class | Count |`,
  `| --- | --- |`,
  `| identical bytes | ${counts.identical} |`,
  `| different bytes | ${counts.different} |`,
  `| accepted by JCS only | ${counts.jcs_only} |`,
  `| accepted by legacy only | ${counts.legacy_only} |`,
  `| rejected by both | ${counts.rejected_by_both} |`,
  `| skipped (not JSON) | ${counts.skipped} |`,
  "",
  "## Findings",
  "",
  counts.different === 0
    ? "No fixture in this repository produced different canonical bytes. Existing signed records whose payloads stay inside the shared accepted set remain verifiable under JCS."
    : `${counts.different} inputs produced different bytes. Those records stay on the legacy verifier path.`,
  "",
  "Accepted-by-one-only cases are the known split: depth 9 through 64 is JCS-only, and lone surrogates are legacy-only. Depth 8 is accepted by both. Depth 65 is rejected by both.",
  "",
  "## Non-identical rows",
  "",
  "| Path | Class | Detail |",
  "| --- | --- | --- |",
  ...notable.map((row) => `| ${row.path} | ${row.class} | ${row.detail ?? ""} |`),
  "",
].join("\n");
writeFileSync(join(ROOT, "spec/reports/canonical-differential.md"), md);
process.stdout.write(`${JSON.stringify(counts)}\n`);
