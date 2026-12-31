import { verifyDecision, type DecisionRecord } from "@gatepass/receipt";

export const RECEIPT_META = "com.usegatepass/receipt";

export interface Authorization {
  ok: boolean;
  reason: string;
  payloadHash: string | null;
}

export function authorizeCall(input: {
  tool: string;
  args: Record<string, unknown>;
  meta: Record<string, unknown> | undefined;
  revokedPayloads: readonly string[];
  spent: ReadonlySet<string>;
}): Authorization {
  const receipt = input.meta?.[RECEIPT_META];
  if (receipt === undefined) return { ok: false, reason: "receipt_required", payloadHash: null };
  const verdict = verifyDecision(receipt, { args: input.args, revokedPayloads: input.revokedPayloads });
  const record = verdict.signatureOk ? (receipt as DecisionRecord) : null;
  if (!record || verdict.status !== "Valid") {
    return { ok: false, reason: verdict.status.toLowerCase(), payloadHash: record?.payloadHash ?? null };
  }
  if (record.tool !== input.tool) return { ok: false, reason: "tool", payloadHash: record.payloadHash };
  if (record.result !== "recorded") return { ok: false, reason: "not_approved", payloadHash: record.payloadHash };
  if (input.spent.has(record.payloadHash)) return { ok: false, reason: "replay", payloadHash: record.payloadHash };
  return { ok: true, reason: "ok", payloadHash: record.payloadHash };
}
