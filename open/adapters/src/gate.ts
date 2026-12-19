import { argsHash, canonicalArgs, issueDecision, randomBytes, verifyDecision, type DecisionRecord } from "@gatepass/receipt";

export const RECEIPT_META = "com.usegatepass/receipt";

const KEY = randomBytes(32);

export interface GateResult {
  ok: boolean;
  reason: string;
  forwarded: boolean;
  output?: string;
}

export class ExactGate {
  private readonly spent = new Set<string>();
  calls = 0;

  issue(tool: string, args: Record<string, unknown>, id: string): DecisionRecord {
    return issueDecision({
      id,
      receiptId: `rcpt-${id}`,
      action: { firmId: "sample-bd", agentId: "agent-desk", permitId: "permit-wire", tool, args },
      caseRef: "WIRE-4401",
      approverId: "approver-ops",
      approverLabel: "J. Rivera",
      decision: "approve",
      at: "2026-12-11T16:20:00.000Z",
      privateKey: KEY,
      namespaceId: "gatepass",
      profileId: "mcp-approval",
      playbookId: "mcp-exact",
      playbookVersion: "2026-12-11",
      policyId: "mcp-exact",
      policyVersion: "2026-12-11",
      presence: "ed25519_local",
    });
  }

  check(tool: string, rawArgs: unknown, receipt: unknown): GateResult {
    return this.decide(tool, rawArgs, receipt, false);
  }

  run(tool: string, rawArgs: unknown, receipt: unknown): GateResult {
    return this.decide(tool, rawArgs, receipt, true);
  }

  private decide(tool: string, rawArgs: unknown, receipt: unknown, spend: boolean): GateResult {
    let args: Record<string, unknown>;
    try {
      args = canonicalArgs(rawArgs ?? {});
    } catch {
      return { ok: false, reason: "arguments", forwarded: false };
    }
    if (receipt === undefined || receipt === null) return { ok: false, reason: "receipt_required", forwarded: false };
    const verdict = verifyDecision(receipt, { args });
    const record = verdict.signatureOk ? (receipt as DecisionRecord) : null;
    if (!record || verdict.status !== "Valid") return { ok: false, reason: verdict.status.toLowerCase(), forwarded: false };
    if (record.tool !== tool) return { ok: false, reason: "tool", forwarded: false };
    if (record.result !== "recorded") return { ok: false, reason: "not_approved", forwarded: false };
    if (this.spent.has(record.payloadHash)) return { ok: false, reason: "replay", forwarded: false };
    if (!spend) return { ok: true, reason: "ok", forwarded: false };
    this.spent.add(record.payloadHash);
    this.calls += 1;
    return { ok: true, reason: "ok", forwarded: true, output: `${tool}:${argsHash(args)}` };
  }
}

export function receiptFrom(meta: unknown): unknown {
  if (!meta || typeof meta !== "object") return undefined;
  return (meta as Record<string, unknown>)[RECEIPT_META];
}
