import {
  VERDICT_LABELS,
  type RecordResult,
  type VerifyResult,
} from "gatepass-verify";

export interface VerdictRow {
  index: number;
  id: string;
  format: string;
  verdict: string;
  label: string;
  summary: string;
  passed: boolean;
}

/** Rows the verifier view prints. Labels come from the shared package. */
export function verdictRows(result: VerifyResult): VerdictRow[] {
  return result.records.map((record) => ({
    index: record.index,
    id: record.id ?? "-",
    format: record.format,
    verdict: record.verdict,
    label: VERDICT_LABELS[record.verdict],
    summary: record.summary,
    passed: record.verdict === "valid",
  }));
}

export function formatLabel(format: string): string {
  if (format === "keel-permit") return "Keel Permit";
  if (format === "haps") return "HAPS";
  if (format === "action-v1") return "ACTION-v1";
  if (format === "afr") return "Flight recorder";
  return "Unknown";
}

export function rowMatchesRecord(row: VerdictRow, record: RecordResult): boolean {
  return row.verdict === record.verdict && row.label === record.label && row.label === VERDICT_LABELS[record.verdict];
}

export interface ChainState {
  state: "intact" | "broken" | "none";
  label: string;
}

export function chainState(result: VerifyResult): ChainState {
  const chained = result.records.filter((record) => record.format === "afr");
  if (chained.length === 0) {
    return { state: "none", label: "No hash chain in this format" };
  }
  const broken = chained.some((record) => record.verdict !== "valid");
  if (broken) return { state: "broken", label: "Signature chain broken" };
  return { state: "intact", label: "Signature chain intact" };
}
