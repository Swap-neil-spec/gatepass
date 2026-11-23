import { appendFileSync, chmodSync, existsSync, readFileSync } from "node:fs";
import { verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { parseMajor } from "./amount.js";
import type { LiveGrant } from "./plan.js";

export interface RecordLog {
  records: DecisionRecordDoc[];
  head: string | null;
  seq: number;
  grants: LiveGrant[];
  chainOk: boolean;
  broken: number;
}

export function readRecordLog(file: string): RecordLog {
  if (!existsSync(file)) return { records: [], head: null, seq: 1, grants: [], chainOk: true, broken: 0 };
  let text = "";
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return { records: [], head: null, seq: 1, grants: [], chainOk: false, broken: 1 };
  }
  const records: DecisionRecordDoc[] = [];
  let broken = 0;
  let chainOk = true;
  let previous: string | null = null;
  for (const line of text.split("\n")) {
    if (line.trim().length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line) as unknown;
    } catch {
      broken += 1;
      chainOk = false;
      continue;
    }
    const check = verifyDecisionRecord(parsed);
    if (!check.ok || !check.record) {
      broken += 1;
      chainOk = false;
      continue;
    }
    if (records.length > 0 && check.record.prevHash !== previous) chainOk = false;
    if (records.length === 0 && check.record.prevHash !== null) chainOk = false;
    previous = check.record.payloadHash;
    records.push(check.record);
  }
  return {
    records,
    head: records.at(-1)?.payloadHash ?? null,
    seq: nextSeq(records),
    grants: chainOk ? grantsFrom(records) : [],
    chainOk,
    broken,
  };
}

export function appendRecord(file: string, record: DecisionRecordDoc): void {
  appendFileSync(file, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

function nextSeq(records: readonly DecisionRecordDoc[]): number {
  let max = 0;
  for (const record of records) {
    const match = /_(\d+)$/.exec(record.id);
    if (match?.[1]) max = Math.max(max, Number(match[1]));
  }
  return max + 1;
}

function grantsFrom(records: readonly DecisionRecordDoc[]): LiveGrant[] {
  const revoked = new Set<string>();
  for (const record of records) {
    if (record.result === "revoked" && record.prevHash) revoked.add(record.prevHash);
  }
  const grants: LiveGrant[] = [];
  for (const record of records) {
    const grant = record.budgetGrant;
    if (!grant || record.revokeStatus === "revoked" || revoked.has(record.payloadHash)) continue;
    const maxMinor = parseMajor(grant.maxSum);
    if (maxMinor === null) continue;
    grants.push({
      payloadHash: record.payloadHash,
      recordId: record.id,
      policyDigest: grant.policyDigest,
      currency: grant.currency,
      tools: grant.tools,
      windowStart: grant.windowStart,
      windowEnd: grant.windowEnd,
      maxCount: grant.maxCount,
      maxSum: grant.maxSum,
      maxMinor,
      spentCount: 0,
      spentMinor: 0n,
      revoked: false,
    });
  }
  for (const record of records) {
    if (record.revokeStatus === "revoked" || record.result === "denied" || record.result === "revoked") continue;
    const amount = record.amount && record.currency ? parseMajor(record.amount) : null;
    if (amount === null) continue;
    const grant = record.budgetGrant
      ? grants.find((item) => item.payloadHash === record.payloadHash)
      : grants.find((item) => item.payloadHash === record.budgetRef);
    if (!grant || grant.currency !== record.currency) continue;
    grant.spentCount += 1;
    grant.spentMinor += amount;
  }
  return grants;
}
