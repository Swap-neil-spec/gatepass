import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { readRecordLog } from "./record-log.js";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface EvidenceSummary {
  from: string;
  to: string;
  policyVersions: string[];
  records: number;
  unreadable: number;
  invalid: number;
  counts: { approved: number; standing: number; denied: number; revoked: number };
  amounts: { currency: string; approved: string; denied: string; standing: string }[];
  approvers: { id: string; label: string; approved: number; denied: number }[];
  revocations: { id: string; priorHash: string | null; tool: string }[];
}

export function exportEvidence(input: { logFile: string; from: string; to: string; outDir: string }): { ok: true; summary: EvidenceSummary } | { ok: false; message: string } {
  if (!DAY.test(input.from) || !DAY.test(input.to) || input.from > input.to) {
    return { ok: false, message: "Use --from YYYY-MM-DD and --to YYYY-MM-DD, with from on or before to." };
  }
  let raw = "";
  try {
    raw = readFileSync(input.logFile, "utf8");
  } catch {
    return { ok: false, message: `The record log ${input.logFile} could not be read.` };
  }
  const checked = readRecordLog(input.logFile);
  const lines = raw.split("\n").filter((line) => line.trim().length > 0);
  const invalid = lines.length - checked.records.length;
  const selected = checked.records.filter((record) => {
    const day = record.at.slice(0, 10);
    return day >= input.from && day <= input.to;
  });
  const summary = summarize(selected, input.from, input.to, invalid);
  mkdirSync(input.outDir, { recursive: true });
  writeFileSync(join(input.outDir, "records.json"), `${JSON.stringify(selected, null, 2)}\n`);
  writeFileSync(join(input.outDir, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  writeFileSync(join(input.outDir, "report.html"), reportHtml(summary, selected));
  return { ok: true, summary };
}

function summarize(records: DecisionRecordDoc[], from: string, to: string, invalid: number): EvidenceSummary {
  const counts = { approved: 0, standing: 0, denied: 0, revoked: 0 };
  const amounts = new Map<string, { approved: bigint; denied: bigint; standing: bigint }>();
  const approvers = new Map<string, { id: string; label: string; approved: number; denied: number }>();
  const revocations: EvidenceSummary["revocations"] = [];
  const versions = new Set<string>();
  for (const record of records) {
    versions.add(record.policyVersion);
    if (record.result === "revoked" || record.revokeStatus === "revoked") {
      counts.revoked += 1;
      revocations.push({ id: record.id, priorHash: record.prevHash, tool: record.tool });
    } else if (record.result === "denied") counts.denied += 1;
    else if (record.result === "recorded") counts.standing += 1;
    else counts.approved += 1;
    addAmount(amounts, record);
    for (const signature of record.signatures ?? []) {
      const row = approvers.get(signature.approverId) ?? { id: signature.approverId, label: signature.approverLabel, approved: 0, denied: 0 };
      if (signature.decision === "deny") row.denied += 1;
      else row.approved += 1;
      approvers.set(signature.approverId, row);
    }
  }
  return {
    from,
    to,
    policyVersions: [...versions].sort(),
    records: records.length,
    unreadable: invalid,
    invalid,
    counts,
    amounts: [...amounts.entries()].map(([currency, totals]) => ({
      currency,
      approved: major(totals.approved),
      denied: major(totals.denied),
      standing: major(totals.standing),
    })),
    approvers: [...approvers.values()],
    revocations,
  };
}

function addAmount(amounts: Map<string, { approved: bigint; denied: bigint; standing: bigint }>, record: DecisionRecordDoc): void {
  if (!record.amount || !record.currency) return;
  const minor = majorToMinor(record.amount);
  if (minor === null) return;
  const row = amounts.get(record.currency) ?? { approved: 0n, denied: 0n, standing: 0n };
  if (record.result === "denied") row.denied += minor;
  else if (record.result === "recorded") row.standing += minor;
  else if (record.result !== "revoked") row.approved += minor;
  amounts.set(record.currency, row);
}

function majorToMinor(value: string): bigint | null {
  const match = /^(\d{1,12})\.(\d{2})$/.exec(value);
  if (!match?.[1] || !match[2]) return null;
  return BigInt(match[1]) * 100n + BigInt(match[2]);
}

function major(minor: bigint): string {
  return `${(minor / 100n).toString()}.${(minor % 100n).toString().padStart(2, "0")}`;
}

function reportHtml(summary: EvidenceSummary, records: DecisionRecordDoc[]): string {
  const rows = records.map((record) => {
    const check = verifyDecisionRecord(record);
    const verdict = !check.ok ? "Invalid" : record.result === "revoked" || record.revokeStatus === "revoked" ? "Revoked" : "Valid";
    const who = (record.signatures ?? []).map((item) => escapeHtml(item.approverLabel)).join(", ") || "Standing policy";
    return `<tr><td>${escapeHtml(record.at)}</td><td>${escapeHtml(record.tool)}</td><td>${escapeHtml(record.result)}</td><td>${escapeHtml(record.amount ?? "")} ${escapeHtml(record.currency ?? "")}</td><td>${who}</td><td>${verdict}</td><td><code>${escapeHtml(record.id)}</code></td></tr>`;
  });
  const amountRows = summary.amounts.map((row) => `<tr><td>${escapeHtml(row.currency)}</td><td>${escapeHtml(row.approved)}</td><td>${escapeHtml(row.standing)}</td><td>${escapeHtml(row.denied)}</td></tr>`);
  const approverRows = summary.approvers.map((row) => `<tr><td>${escapeHtml(row.label)}</td><td><code>${escapeHtml(row.id)}</code></td><td>${row.approved}</td><td>${row.denied}</td></tr>`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GatePass evidence pack</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; background: #f4f1eb; color: #1c1915; font: 16px/1.5 "Iowan Old Style", Palatino, Georgia, serif; }
  main { max-width: 56rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 0.25rem; }
  h2 { font-size: 1.25rem; margin: 2rem 0 0.5rem; }
  p, td, th { overflow-wrap: anywhere; }
  .lede { color: #5c564e; }
  table { width: 100%; border-collapse: collapse; background: #fbfaf7; }
  th, td { text-align: left; padding: 0.45rem 0.5rem; border-bottom: 1px solid #e6dfd4; vertical-align: top; }
  th { color: #5c564e; font-weight: 600; }
  code { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; font-size: 0.85em; }
  @media print { body { background: #fff; } main { max-width: none; } }
</style>
</head>
<body>
<main>
  <h1>GatePass evidence pack</h1>
  <p class="lede">${escapeHtml(summary.from)} through ${escapeHtml(summary.to)}. Policy version in force: ${escapeHtml(summary.policyVersions.join(", ") || "none")}.</p>
  <p>${summary.records} records. ${summary.counts.approved} approved, ${summary.counts.standing} standing, ${summary.counts.denied} denied, ${summary.counts.revoked} revoked. ${summary.invalid} lines in the log did not verify and are not in this pack.</p>
  <h2>Amounts</h2>
  <table>
    <thead><tr><th>Currency</th><th>Approved</th><th>Standing</th><th>Denied</th></tr></thead>
    <tbody>${amountRows.join("") || "<tr><td colspan=\"4\">No amounts on these records.</td></tr>"}</tbody>
  </table>
  <h2>Approvers</h2>
  <table>
    <thead><tr><th>Person</th><th>Key</th><th>Approved</th><th>Denied</th></tr></thead>
    <tbody>${approverRows.join("") || "<tr><td colspan=\"4\">No person signed these records.</td></tr>"}</tbody>
  </table>
  <h2>Records</h2>
  <table>
    <thead><tr><th>When</th><th>Tool</th><th>Result</th><th>Amount</th><th>Approved by</th><th>Check</th><th>Record</th></tr></thead>
    <tbody>${rows.join("") || "<tr><td colspan=\"7\">No records in this range.</td></tr>"}</tbody>
  </table>
  <h2>Check offline</h2>
  <p>Each file in records.json is a Decision Record. Version 2 binds <code>rawArgsHash</code> to the canonical JSON of the original tool arguments. <code>caseRef</code> is gate metadata and is not part of that hash. Check a record with <code>node --import tsx packages/cli/src/main.ts verify record.json --args args.json</code>. No network is required. A changed argument does not match.</p>
</main>
</body>
</html>
`;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
