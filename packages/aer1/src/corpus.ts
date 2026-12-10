import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  anchorReport,
  chainV07Failures,
  checkReceipt,
  commitmentFailures,
  evaluateIdBinding,
  expectedAnchorOutcome,
  merkleRoot,
  referenceProfileFailures,
  simpleChainFailures,
  unicodeDigest,
  workflowRoot,
  workflowVerdictFailures,
} from "./check.js";
import { isObject } from "./json.js";

export type Disposition = "pass" | "skip" | "mismatch";

export interface CorpusRow {
  path: string;
  name: string;
  disposition: Disposition;
  detail: string;
}

export function classifyTree(root: string): CorpusRow[] {
  const rows: CorpusRow[] = [];
  const base = join(root, "base");
  for (const kind of ["valid", "invalid", "invalid-profile", "anchored"] as const) {
    const dir = join(base, "test-vectors", kind);
    for (const name of readdirSync(dir).filter((item) => item.endsWith(".json")).sort()) {
      const rel = `base/test-vectors/${kind}/${name}`;
      const raw = readFileSync(join(dir, name), "utf8");
      rows.push(classifyReceiptFile(rel, name, kind, raw));
    }
  }
  rows.push(...classifyBundles(root));
  return rows;
}

export function tally(rows: CorpusRow[]): { pass: number; skip: number; mismatch: number } {
  return {
    pass: rows.filter((row) => row.disposition === "pass").length,
    skip: rows.filter((row) => row.disposition === "skip").length,
    mismatch: rows.filter((row) => row.disposition === "mismatch").length,
  };
}

export function renderTable(rows: CorpusRow[]): string {
  const groups = new Map<string, { pass: number; skip: number; mismatch: number }>();
  for (const row of rows) {
    const file = row.path.split("#")[0] ?? row.path;
    const group = groups.get(file) ?? { pass: 0, skip: 0, mismatch: 0 };
    group[row.disposition] += 1;
    groups.set(file, group);
  }
  const lines = ["| file | pass | skip | mismatch |", "| --- | ---: | ---: | ---: |"];
  for (const [file, group] of groups) lines.push(`| ${file} | ${group.pass} | ${group.skip} | ${group.mismatch} |`);
  const sum = tally(rows);
  lines.push(`| total | ${sum.pass} | ${sum.skip} | ${sum.mismatch} |`);
  return lines.join("\n");
}

function classifyReceiptFile(rel: string, name: string, kind: string, raw: string): CorpusRow {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return row(rel, name, "mismatch", "file is not JSON");
  }
  if (kind === "valid") {
    const check = checkReceipt(parsed, raw);
    return agree(rel, name, check.failures.length === 0, "valid receipt was rejected", check.failures[0] ?? "conformant");
  }
  if (kind === "invalid") {
    const check = checkReceipt(parsed, raw);
    return agree(rel, name, check.failures.length > 0, "invalid receipt was accepted", check.failures[0] ?? "accepted");
  }
  if (kind === "invalid-profile") {
    const core = checkReceipt(parsed, raw);
    const profile = referenceProfileFailures(parsed);
    const ok = core.failures.length === 0 && profile.length > 0;
    return agree(rel, name, ok, "profile boundary disagreed", profile[0] ?? core.failures[0] ?? "accepted");
  }
  const core = checkReceipt(parsed, raw);
  const outcome = anchorReport(parsed, true).outcome;
  const ok = core.failures.length === 0 && outcome === expectedAnchorOutcome(name);
  return agree(rel, name, ok, `anchor outcome ${outcome}`, outcome);
}

function classifyBundles(root: string): CorpusRow[] {
  const rows: CorpusRow[] = [];
  const unicode = readJson(root, "base/unicode-vectors.json");
  for (const vector of vectorsOf(unicode)) {
    const name = nameOf(vector);
    if (!isObject(vector) || (vector.expected !== "match" && vector.expected !== "mismatch") || typeof vector.payload_base64 !== "string") {
      rows.push(row("base/unicode-vectors.json", name, "skip", "unicode vector shape is outside this checker"));
      continue;
    }
    const digest = unicodeDigest(vector.payload_base64);
    const want = typeof vector.sha256 === "string" ? vector.sha256 : "";
    const matched = digest === want;
    const ok = vector.expected === "match" ? matched : !matched && digest !== null;
    rows.push(agree(`base/unicode-vectors.json#${name}`, name, ok, "unicode digest disagreed", digest ?? "undecodable"));
  }
  const binding = readJson(root, "base/id-binding-vectors.json");
  for (const vector of vectorsOf(binding)) {
    const name = nameOf(vector);
    if (!isObject(vector)) {
      rows.push(row("base/id-binding-vectors.json", name, "skip", "id-binding vector is not an object"));
      continue;
    }
    const got = evaluateIdBinding(vector.receipt, vector.expected_id, vector.resolved_record);
    const ok =
      got.digestOk === (vector.expected_digest === "pass") &&
      got.idState === vector.expected_id_state &&
      got.idVerdict === vector.expected_id_verdict &&
      got.verdictOk === (vector.expected_verdict === "pass");
    rows.push(agree(`base/id-binding-vectors.json#${name}`, name, ok, `id_verdict ${got.idVerdict}`, got.idState));
  }
  const anchors = readJson(root, "base/anchor-vectors.json");
  for (const vector of vectorsOf(anchors)) {
    const name = nameOf(vector);
    if (!isObject(vector)) {
      rows.push(row("base/anchor-vectors.json", name, "skip", "anchor vector is not an object"));
      continue;
    }
    const receipt = vector.receipt ?? (typeof vector.file === "string" ? readJson(root, `base/${vector.file}`) : null);
    const report = anchorReport(receipt, vector.evaluate !== false);
    const ok =
      report.present === vector.expected_present &&
      report.evaluated === vector.expected_evaluated &&
      report.outcome === vector.expected_anchor_outcome;
    rows.push(agree(`base/anchor-vectors.json#${name}`, name, ok, `anchor ${report.outcome}`, report.outcome));
  }
  rows.push(...expectChain(root, "base/chain-vectors.json", simpleChainFailures));
  rows.push(...expectChain(root, "base/chain-vectors-v07.json", chainV07Failures));
  const commitments = readRaw(root, "base/commitment-vectors.json");
  const parsedCommitments = JSON.parse(commitments) as unknown;
  for (const vector of vectorsOf(parsedCommitments)) {
    const name = nameOf(vector);
    if (!isObject(vector) || (vector.expected_verdict !== "valid" && vector.expected_verdict !== "invalid")) {
      rows.push(row("base/commitment-vectors.json", name, "skip", "commitment expectation is not valid or invalid"));
      continue;
    }
    const slice = rawSlice(commitments, name);
    const failures = commitmentFailures(vector.timeline, vector.commitment, slice);
    const ok = (failures.length === 0) === (vector.expected_verdict === "valid");
    rows.push(agree(`base/commitment-vectors.json#${name}`, name, ok, failures[0] ?? "valid", vector.expected_verdict));
  }
  const merkle = readJson(root, "base/merkle-vectors.json");
  for (const vector of vectorsOf(merkle)) {
    const name = nameOf(vector);
    if (!isObject(vector)) {
      rows.push(row("base/merkle-vectors.json", name, "skip", "merkle vector is not an object"));
      continue;
    }
    if (Array.isArray(vector.receipt_ids)) {
      const got = merkleRoot(vector.receipt_ids.filter((item): item is string => typeof item === "string"));
      const rootOk = got === vector.expected_root && got !== vector.must_not_equal;
      rows.push(agree(`base/merkle-vectors.json#${name}`, name, rootOk, `root ${got}`, String(vector.expected_root)));
      if (vector.expected_workflow_verdict === "valid" || vector.expected_workflow_verdict === "invalid") {
        const failures = workflowVerdictFailures(vector.receipt_ids.filter((item): item is string => typeof item === "string"));
        const verdict = failures.length > 0 ? "invalid" : "valid";
        let ok = verdict === vector.expected_workflow_verdict;
        if (ok && verdict === "invalid" && typeof vector.rejected_by === "string") {
          ok = failures.some((failure) => failure.includes(vector.rejected_by as string));
        }
        rows.push(agree(`base/merkle-vectors.json#${name}/workflow`, `${name} workflow`, ok, failures[0] ?? verdict, verdict));
      }
    } else if (Array.isArray(vector.leaves)) {
      const leaves = vector.leaves.filter(isObject).slice().sort((a, b) => Number(a.seq) - Number(b.seq));
      let level = leaves.map((leaf) => digestOf(String(leaf.preimage)));
      while (level.length > 1) {
        if (level.length % 2) level.push(level.at(-1)!);
        const next: Buffer[] = [];
        for (let i = 0; i < level.length; i += 2) next.push(shaPair(level[i]!, level[i + 1]!));
        level = next;
      }
      const got = level[0]?.toString("hex") ?? "";
      const ok = got === vector.expected_root && got !== vector.must_not_equal;
      rows.push(agree(`base/merkle-vectors.json#${name}`, name, ok, `legacy root ${got}`, String(vector.expected_root)));
    } else rows.push(row("base/merkle-vectors.json", name, "skip", "merkle vector has neither receipt ids nor leaves"));
  }
  const workflow = readJson(root, "workflow-merkle-seq-output-v1.json");
  for (const vector of vectorsOf(workflow)) {
    const name = nameOf(vector);
    if (!isObject(vector) || typeof vector.merkle_version !== "string" || !Array.isArray(vector.steps)) {
      rows.push(row("workflow-merkle-seq-output-v1.json", name, "skip", "workflow vector shape is outside this checker"));
      continue;
    }
    const got = workflowRoot(vector.merkle_version, vector.steps);
    let ok = vector.expected_verdict === "valid" && got.error === null && got.root === vector.merkle_root;
    if (isObject(vector.cross_version_evaluation)) {
      const cross = vector.cross_version_evaluation;
      const alt = workflowRoot(String(cross.merkle_version), vector.steps);
      const crossOk =
        cross.expected_verdict === "invalid" &&
        (alt.root === null || alt.root !== vector.merkle_root) &&
        (cross.computed_root === null ? alt.root === null : alt.root === cross.computed_root);
      ok = ok && crossOk;
    }
    rows.push(agree(`workflow-merkle-seq-output-v1.json#${name}`, name, ok, got.error ?? got.root ?? "no root", String(vector.merkle_root)));
  }
  return rows;
}

function expectChain(root: string, path: string, check: (timeline: unknown) => string[]): CorpusRow[] {
  const parsed = readJson(root, path);
  return vectorsOf(parsed).map((vector) => {
    const name = nameOf(vector);
    if (!isObject(vector) || (vector.expected_verdict !== "valid" && vector.expected_verdict !== "invalid")) {
      return row(path, name, "skip", "chain expectation is not valid or invalid");
    }
    const timeline = vector.timeline ?? vector.entries;
    const failures = check(timeline);
    const ok = (failures.length === 0) === (vector.expected_verdict === "valid");
    return agree(`${path}#${name}`, name, ok, failures[0] ?? "valid", String(vector.expected_verdict));
  });
}

function agree(path: string, name: string, ok: boolean, mismatch: string, detail: string): CorpusRow {
  return row(path, name, ok ? "pass" : "mismatch", ok ? detail : mismatch);
}

function row(path: string, name: string, disposition: Disposition, detail: string): CorpusRow {
  return { path, name, disposition, detail };
}

function readJson(root: string, path: string): unknown {
  return JSON.parse(readRaw(root, path)) as unknown;
}

function readRaw(root: string, path: string): string {
  return readFileSync(join(root, path), "utf8");
}

function vectorsOf(value: unknown): unknown[] {
  return isObject(value) && Array.isArray(value.vectors) ? value.vectors : [];
}

function nameOf(value: unknown): string {
  return isObject(value) && typeof value.name === "string" ? value.name : "unnamed";
}

function rawSlice(raw: string, name: string): string {
  const at = raw.indexOf(`"name": "${name}"`);
  if (at < 0) return "";
  const next = raw.indexOf('"name":', at + 8);
  return raw.slice(at, next === -1 ? undefined : next);
}

function digestOf(text: string): Buffer {
  return createHash("sha256").update(text, "utf8").digest();
}

function shaPair(left: Buffer, right: Buffer): Buffer {
  return createHash("sha256").update(Buffer.concat([left, right])).digest();
}
