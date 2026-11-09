import {
  createProxyGate,
  formatNote,
  recordVerdict,
  type ProxyGate,
  type ReviewResult,
} from "../../packages/mcp-proxy/src/index.js";

export type PersonDecision = "approve" | "deny";

export function openSampleGate(): ProxyGate {
  return createProxyGate();
}

export function beginApproval(gate: ProxyGate, tool: string, args: Record<string, unknown>, now: string): ReviewResult {
  return gate.review({ tool, args, now });
}

/**
 * Finish with the arguments the person actually accepted.
 * If a framework lets someone edit the arguments, pass the edited object
 * and the action hash from a new beginApproval of that object.
 * The hash from the earlier arguments will not match.
 */
export function finishApproval(
  gate: ProxyGate,
  tool: string,
  args: Record<string, unknown>,
  now: string,
  actionHash: string,
  decision: PersonDecision,
  nonce: string,
): ReviewResult {
  return gate.review({ tool, args, now, actionHash, decision, nonce });
}

export function explain(result: ReviewResult): string {
  return formatNote(result);
}

export function verdictOf(record: unknown): ReturnType<typeof recordVerdict> {
  return recordVerdict(record);
}
