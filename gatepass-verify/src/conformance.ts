import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verify } from "./verify.js";

/** Formats this command can actually check. Anything else is unsupported, not a pass. */
export const IMPLEMENTED_FORMATS = ["keel-permit", "haps", "action-v1", "afr"] as const;

const PASSING = new Set(["valid", "verified", "verified_keyed"]);

export type Disposition = "pass" | "mismatch" | "unsupported" | "license_unclear";

export interface CorpusItem {
  corpus: string;
  id: string;
  format: string;
  expected: string;
  license: string;
  file: string | null;
}

export interface ItemReport {
  corpus: string;
  id: string;
  format: string;
  expected: string;
  disposition: Disposition;
  detail: string;
}

export interface FormatTally {
  corpus: string;
  format: string;
  items: number;
  pass: number;
  mismatch: number;
  unsupported: number;
  licenseUnclear: number;
}

export function classify(item: CorpusItem, bytes: Uint8Array | null, now: Date): ItemReport {
  if (item.license === "unclear") {
    return report(item, "license_unclear", "The license for these bytes was not confirmed, so they were not checked.");
  }
  if (!bytes || bytes.byteLength === 0) {
    return report(item, "unsupported", "Receipt bytes were not available. This is not a pass.");
  }
  const result = verify(bytes, { now });
  const recognized = [...new Set(result.records.map((record) => record.format).filter((format) => format !== "unknown"))];
  const implemented = (IMPLEMENTED_FORMATS as readonly string[]).includes(item.format);
  if (!implemented) {
    if (recognized.length > 0) {
      return report(
        item,
        "mismatch",
        `Auto-detect reported ${recognized.join(", ")} for corpus format ${item.format}, which this tool does not implement. Not a pass.`,
      );
    }
    const summary = result.records[0]?.summary ?? result.error?.message ?? "unrecognized";
    return report(item, "unsupported", `Format ${item.format} is not implemented. ${summary}`);
  }
  if (item.expected.trim() === "") {
    return report(item, "mismatch", `The corpus named no expected verdict. Verifier said ${describe(result)}.`);
  }
  const expectPass = PASSING.has(item.expected);
  const gotPass = result.ok && result.records.length > 0 && result.records.every((record) => record.verdict === "valid");
  const detail = `Expected ${item.expected}. Verifier said ${describe(result)}.`;
  return report(item, expectPass === gotPass ? "pass" : "mismatch", detail);
}

export function tally(reports: readonly ItemReport[]): FormatTally[] {
  const groups = new Map<string, FormatTally>();
  for (const item of reports) {
    const key = `${item.corpus}\n${item.format}`;
    const row = groups.get(key) ?? {
      corpus: item.corpus,
      format: item.format,
      items: 0,
      pass: 0,
      mismatch: 0,
      unsupported: 0,
      licenseUnclear: 0,
    };
    row.items += 1;
    if (item.disposition === "pass") row.pass += 1;
    else if (item.disposition === "mismatch") row.mismatch += 1;
    else if (item.disposition === "unsupported") row.unsupported += 1;
    else row.licenseUnclear += 1;
    groups.set(key, row);
  }
  return [...groups.values()];
}

export function renderTable(reports: readonly ItemReport[]): string {
  const rows = tally(reports);
  const lines = [
    "| corpus | format | items | pass | mismatch | unsupported | license unclear |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.corpus} | ${row.format} | ${row.items} | ${row.pass} | ${row.mismatch} | ${row.unsupported} | ${row.licenseUnclear} |`,
    );
  }
  const sum = rows.reduce(
    (acc, row) => {
      acc.items += row.items;
      acc.pass += row.pass;
      acc.mismatch += row.mismatch;
      acc.unsupported += row.unsupported;
      acc.licenseUnclear += row.licenseUnclear;
      return acc;
    },
    { items: 0, pass: 0, mismatch: 0, unsupported: 0, licenseUnclear: 0 },
  );
  lines.push(
    `| total |  | ${sum.items} | ${sum.pass} | ${sum.mismatch} | ${sum.unsupported} | ${sum.licenseUnclear} |`,
  );
  return lines.join("\n");
}

export function loadIndex(dir: string): CorpusItem[] {
  const index = JSON.parse(readFileSync(resolve(dir, "index.json"), "utf8")) as { items?: unknown };
  if (!Array.isArray(index.items)) throw new Error("index.json needs an items array");
  return index.items.map(readItem);
}

export function runDirectory(dir: string, now: Date): ItemReport[] {
  return loadIndex(dir).map((item) => {
    if (item.license === "unclear" || !item.file) return classify(item, null, now);
    try {
      return classify(item, readFileSync(resolve(dir, item.file)), now);
    } catch {
      return classify({ ...item, file: null }, null, now);
    }
  });
}

function readItem(value: unknown): CorpusItem {
  if (!value || typeof value !== "object") throw new Error("corpus item is not an object");
  const item = value as Record<string, unknown>;
  const corpus = stringField(item, "corpus");
  const id = stringField(item, "id");
  const format = stringField(item, "format");
  const expected = typeof item["expected"] === "string" ? item["expected"] : "";
  const license = typeof item["license"] === "string" ? item["license"] : "unclear";
  const file = typeof item["file"] === "string" && item["file"].length > 0 ? item["file"] : null;
  if (!corpus || !id || !format) throw new Error("corpus item needs corpus, id, and format");
  return { corpus, id, format, expected, license, file };
}

function stringField(item: Record<string, unknown>, key: string): string {
  const value = item[key];
  return typeof value === "string" ? value : "";
}

function describe(result: ReturnType<typeof verify>): string {
  if (result.records.length === 0) return result.error?.message ?? "no record";
  return result.records.map((record) => `${record.format}:${record.verdict}`).join(", ");
}

function report(item: CorpusItem, disposition: Disposition, detail: string): ItemReport {
  return {
    corpus: item.corpus,
    id: item.id,
    format: item.format,
    expected: item.expected,
    disposition,
    detail,
  };
}
