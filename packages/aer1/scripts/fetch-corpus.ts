import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { classifyTree, renderTable, tally } from "../src/corpus.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", ".corpus-cache");
const indexUrl = "https://zambo.dev/aer1/corpus.json";
const indexBytes = curl(indexUrl);
const index = JSON.parse(indexBytes.toString("utf8")) as {
  base_url?: string;
  vector_count?: number;
  check_count?: number;
  evaluated_set_digest?: string;
  draft?: string;
  kit_version?: string;
  files?: Array<{ path?: string; sha256?: string; vectors?: number; checks?: number }>;
};
const base = String(index.base_url ?? "");
if (!base.endsWith("/")) throw new Error("AER-1 corpus.json has no base_url");
const license = curl(`${base}LICENSE`).toString("utf8");
if (!license.includes("MIT License") || !license.includes("Permission is hereby granted")) {
  throw new Error("AER-1 LICENSE did not show the MIT grant. Nothing was classified.");
}
mkdirSync(root, { recursive: true });
writeFileSync(join(root, "LICENSE"), license);
writeFileSync(join(root, "corpus.json"), indexBytes);
if (!Array.isArray(index.files)) throw new Error("AER-1 corpus.json has no files array");
const files = [...index.files].sort((left, right) => (String(left.path) < String(right.path) ? -1 : 1));
const digests: string[] = [];
for (const entry of files) {
  const path = String(entry.path ?? "");
  const bytes = curl(`${base}${path}`);
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (sha !== entry.sha256) throw new Error(`${path} sha256 ${sha} does not match the index`);
  const dest = join(root, path);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, bytes);
  digests.push(`${path}\0${sha}\n`);
}
const setDigest = `sha256:${createHash("sha256").update(Buffer.from(digests.join(""), "utf8")).digest("hex")}`;
if (setDigest !== index.evaluated_set_digest) throw new Error(`evaluated set digest ${setDigest} does not match the index`);
const rows = classifyTree(root);
const counts = tally(rows);
const summary = {
  fetched_from: indexUrl,
  base_url: base,
  draft: index.draft ?? null,
  kit_version: index.kit_version ?? null,
  vector_count: index.vector_count ?? null,
  check_count: index.check_count ?? null,
  evaluated_set_digest: setDigest,
  classified: rows.length,
  ...counts,
  note: "Skip means this bridge did not apply a check. Mismatch means it applied a check and disagreed. Neither is a conformance claim.",
};
writeFileSync(join(root, "summary.json"), `${JSON.stringify({ ...summary, rows }, null, 2)}\n`);
process.stdout.write(`${renderTable(rows)}\n`);
process.stdout.write(
  `classified ${rows.length} checks. pass ${counts.pass}. skip ${counts.skip}. mismatch ${counts.mismatch}. index vectors ${index.vector_count}. index checks ${index.check_count}. ${setDigest}\n`,
);
if (counts.mismatch > 0) process.exitCode = 1;

function curl(url: string): Buffer {
  const result = spawnSync("curl", ["-fsSL", "--retry", "3", "--retry-delay", "1", url], {
    encoding: "buffer",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0 || !result.stdout) throw new Error(`could not download ${url}`);
  return result.stdout;
}
