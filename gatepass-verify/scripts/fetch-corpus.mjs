import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cache = join(dirname(fileURLToPath(import.meta.url)), "..", ".conformance-cache");
const asqavVectors = "https://raw.githubusercontent.com/jagmarques/asqav-sdk/main/verifier/conformance-vectors/";
const asqavNotice = "https://raw.githubusercontent.com/jagmarques/asqav-sdk/main/conformance/NOTICE";

const items = [];

const notice = curl(asqavNotice).toString("utf8");
if (!notice.includes("Apache License, Version 2.0") || !notice.includes("verifier/conformance-vectors/")) {
  throw new Error("Asqav NOTICE did not show the Apache-2.0 grant for the conformance vectors. Nothing was saved.");
}

const manifest = JSON.parse(curl(`${asqavVectors}manifest.json`).toString("utf8"));
if (!Array.isArray(manifest)) throw new Error("Asqav manifest is not an array");
for (const row of manifest) {
  const id = String(row.dir ?? "");
  const format = String(row.format ?? "");
  const expected = typeof row.outcome === "string" ? row.outcome : "";
  const rel = `asqav/${id}/receipt.json`;
  let file = null;
  if (id) {
    const fetched = curlOptional(`${asqavVectors}${id}/receipt.json`);
    if (fetched) {
      writeBytes(join(cache, rel), fetched);
      file = rel;
    }
  }
  items.push({ corpus: "asqav", id, format, expected, license: "Apache-2.0", file });
}

const corpus = JSON.parse(curl("https://zambo.dev/aer1/corpus.json").toString("utf8"));
const base = String(corpus.base_url ?? "");
if (!base.endsWith("/")) throw new Error("AER-1 corpus.json has no base_url");
const license = curl(`${base}LICENSE`).toString("utf8");
if (!license.includes("MIT License") || !license.includes("Permission is hereby granted")) {
  throw new Error("AER-1 LICENSE did not show the MIT grant. AER-1 vectors were not saved.");
}
writeBytes(join(cache, "aer1-LICENSE"), Buffer.from(license));
const declared = Number(corpus.vector_count);
if (!Array.isArray(corpus.files)) throw new Error("AER-1 corpus.json has no files array");
for (const entry of corpus.files) {
  const path = String(entry.path ?? "");
  const fetched = path ? curlOptional(`${base}${path}`) : null;
  if (!fetched) {
    items.push({
      corpus: "aer1",
      id: path || "missing",
      format: "aer1",
      expected: "",
      license: "MIT",
      file: null,
    });
    continue;
  }
  let parsed = null;
  try {
    parsed = JSON.parse(fetched.toString("utf8"));
  } catch {
    parsed = null;
  }
  const vectors = parsed && Array.isArray(parsed.vectors) ? parsed.vectors : null;
  if (!vectors) {
    const rel = `aer1/files/${path}`;
    writeBytes(join(cache, rel), fetched);
    items.push({
      corpus: "aer1",
      id: path,
      format: "aer1",
      expected: expectedOf(parsed),
      license: "MIT",
      file: rel,
    });
    continue;
  }
  vectors.forEach((vector, index) => {
    const name = vector && typeof vector.name === "string" ? vector.name : String(index);
    const rel = `aer1/items/${safe(`${path}__${name}`)}.json`;
    writeBytes(join(cache, rel), Buffer.from(JSON.stringify(vector)));
    items.push({
      corpus: "aer1",
      id: `${path}#${name}`,
      format: "aer1",
      expected: expectedOf(vector),
      license: "MIT",
      file: rel,
    });
  });
}

const index = {
  fetched_at: new Date().toISOString(),
  asqav_manifest_items: manifest.length,
  aer1_declared_vector_count: Number.isFinite(declared) ? declared : null,
  aer1_base_url: base,
  note: "Fetched for a local conformance run. Not vendored. Unsupported is not a pass.",
  items,
};
writeBytes(join(cache, "index.json"), Buffer.from(`${JSON.stringify(index, null, 2)}\n`));
process.stdout.write(
  `Wrote ${items.length} corpus items to ${cache} (asqav manifest ${manifest.length}, aer1 declared ${declared}).\n`,
);

function expectedOf(value) {
  if (!value || typeof value !== "object") return "";
  if (typeof value.expected_verdict === "string") return value.expected_verdict;
  if (typeof value.verification_status === "string") return value.verification_status;
  if (typeof value.expected_anchor_outcome === "string") return value.expected_anchor_outcome;
  return "";
}

function safe(value) {
  return value.replace(/[^A-Za-z0-9._-]+/g, "_");
}

function writeBytes(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

function curl(url) {
  const bytes = curlOptional(url);
  if (!bytes) throw new Error(`could not download ${url}`);
  return bytes;
}

function curlOptional(url) {
  const result = spawnSync("curl", ["-fsSL", "--retry", "3", "--retry-delay", "1", url], {
    encoding: "buffer",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0 || !result.stdout) return null;
  return result.stdout;
}
