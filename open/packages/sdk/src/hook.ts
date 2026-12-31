import type { Client } from "@modelcontextprotocol/client";
import { canonicalArgs, parseJsonStrict } from "@gatepass/receipt";

export const RECEIPT_META = "com.usegatepass/receipt";

export interface ExactCall {
  name: string;
  arguments: Record<string, unknown>;
  /** Raw JSON for the tool arguments. Duplicate keys are refused before canonicalization. */
  argumentsJson?: string;
  firmId: string;
  agentId: string;
  permitId: string;
  caseRef: string;
  idempotencyKey: string;
  approverLabel: string;
}

export interface ToolResult {
  isError?: boolean;
  content?: unknown;
  structuredContent?: unknown;
}

export interface ToolClient {
  callTool(input: { name: string; arguments?: Record<string, unknown>; _meta?: Record<string, unknown> }): Promise<ToolResult>;
}

export interface ApprovalView {
  status?: string;
  verdict?: string;
  receipt?: unknown;
}

/**
 * Ask GatePass, then call the tool with the Decision Record attached.
 * A tool the predicate marks as not needing approval is forwarded with no receipt.
 * Anything other than an approved Valid receipt does not call the tool.
 */
export async function callWithExactApproval(input: {
  tool: ToolClient;
  approver: ToolClient;
  call: ExactCall;
  needsApproval?: (name: string) => boolean;
}): Promise<ToolResult> {
  let rawArgs: unknown = input.call.arguments;
  if (typeof input.call.argumentsJson === "string") {
    rawArgs = parseJsonStrict(input.call.argumentsJson);
  }
  const args = canonicalArgs(rawArgs);
  if (input.needsApproval && !input.needsApproval(input.call.name)) {
    return input.tool.callTool({ name: input.call.name, arguments: args });
  }
  const approval = await input.approver.callTool({
    name: "request_approval",
    arguments: {
      firmId: input.call.firmId,
      agentId: input.call.agentId,
      permitId: input.call.permitId,
      tool: input.call.name,
      args,
      caseRef: input.call.caseRef,
      idempotencyKey: input.call.idempotencyKey,
      approverLabel: input.call.approverLabel,
    },
  });
  const view = (approval.structuredContent ?? {}) as ApprovalView;
  if (approval.isError || view.status !== "approved" || view.verdict !== "Valid" || view.receipt === undefined) {
    return {
      isError: true,
      content: approval.content,
      structuredContent: { status: view.status ?? "blocked", verdict: view.verdict ?? null },
    };
  }
  return input.tool.callTool({
    name: input.call.name,
    arguments: args,
    _meta: { [RECEIPT_META]: view.receipt },
  });
}

export function asToolClient(client: Client): ToolClient {
  return {
    callTool: (call) => client.callTool(call),
  };
}
