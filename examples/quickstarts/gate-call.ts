import { canonical } from "@gatepass/kit";
import {
  createProxyGate,
  formatNote,
  recordVerdict,
  type ProxyGate,
  type ReviewResult,
} from "../../packages/mcp-proxy/src/index.js";

export type PersonDecision = "approve" | "deny";

export function openSampleGate(): ProxyGate {
  return createProxyGate({ sample: true, listen: false });
}

export function beginApproval(gate: ProxyGate, tool: string, args: Record<string, unknown>, now: string): ReviewResult {
  return gate.review({ tool, args, now });
}

/**
 * Finish the call that was started, with those exact arguments.
 * A changed amount does not match. A live proxy does not accept this on the tool call.
 * The person approves on the page on this computer.
 */
export function finishApproval(
  gate: ProxyGate,
  tool: string,
  args: Record<string, unknown>,
  now: string,
  decision: PersonDecision,
): ReviewResult {
  const secret = gate.sessionSecret();
  const pending = gate.listPending(secret);
  const item = pending?.find((row) => row.tool === tool && canonical(row.clean) === canonical(args));
  if (!item) {
    return {
      status: "denied",
      reason: "args_mismatch",
      message: `The approval does not match these arguments. ${tool} was not run.`,
      record: null,
      brief: null,
      verifyUrl: null,
      localUrl: null,
      forwardArgs: null,
      humanUrl: null,
      argsText: null,
    };
  }
  const submitted = gate.submit(secret, { id: item.id, nonce: item.nonce, decision, method: "sample" });
  if (!submitted.ok) {
    return {
      status: "denied",
      reason: "approval_refused",
      message: submitted.message,
      record: null,
      brief: null,
      verifyUrl: null,
      localUrl: null,
      forwardArgs: null,
      humanUrl: null,
      argsText: null,
    };
  }
  return gate.review({ tool, args, now });
}

export function explain(result: ReviewResult): string {
  return formatNote(result);
}

export function verdictOf(record: unknown): ReturnType<typeof recordVerdict> {
  return recordVerdict(record);
}
