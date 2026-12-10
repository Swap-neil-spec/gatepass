/** Public npm name. The package is private and is not published. */
export const PACKAGE_NAME = "gatepass-mcp";

export const PACKAGE_NAME_STATUS = "private" as const;

export const PUBLIC_VERIFY_ORIGIN = "https://verify.usegatepass.com";

export const LOCAL_VERIFY_ORIGIN = "http://127.0.0.1:4173";

/**
 * Tool names that wait for exact-argument approval.
 * A money-shaped input schema is also held, even when the name is not listed.
 */
export const DEFAULT_RISKY_TOOLS = [
  "issue_refund",
  "refund_order",
  "transfer_funds",
  "send_wire",
  "create_transfer",
  "send_payment",
] as const;

export const FIRM_ID = "firm_sample";
export const FIRM_LABEL = "Sample desk";
export const AGENT_ID = "agent_sample";
export const NAMESPACE_ID = "ns_sample";
export const PROFILE_ID = "gp_ns_sample";
export const PLAYBOOK_ID = "pb_sample_ops";
export const POLICY_ID = "gp-proxy-v1";
export const RESERVED_TOOL = "gp_close_unused";
