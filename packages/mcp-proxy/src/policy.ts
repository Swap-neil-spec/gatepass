import { POLICY_ID, RESERVED_TOOL } from "./names.js";

const TOOL_NAME = /^[a-z0-9_]{2,64}$/;

export function toolNameOk(name: string): boolean {
  return TOOL_NAME.test(name) && name !== "revoke" && name !== RESERVED_TOOL;
}

/**
 * A policy the kit can parse for one proxied tool.
 * The money, delete, and permission effects stay deny.
 * An approved refund or transfer is recorded as a send, which is the
 * effect the Decision Record can approve. It is not a money-effect grant.
 */
export function policyDocument(tool: string, risky: boolean, version: string): unknown {
  return {
    id: POLICY_ID,
    version,
    notes: "Drop-in proxy policy for one tool call. Not legal advice. Not a supervision program.",
    approvalWindowSeconds: 300,
    tools: {
      [tool]: { effect: risky ? "send" : "read" },
      [RESERVED_TOOL]: { effect: "close" },
    },
    effects: {
      read: "standing",
      draft: "standing",
      send: "require_approval",
      close: "require_approval",
      delete: "deny",
      money: "deny",
      permission: "deny",
    },
    advice: { appliesTo: [], phrases: [] },
    closeConfirmation: { tool: RESERVED_TOOL, field: "clearingConfirmed", equals: true },
  };
}
