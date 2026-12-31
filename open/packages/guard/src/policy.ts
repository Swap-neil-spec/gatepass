import { parseJsonStrict } from "@gatepass/receipt";

export type ToolRule = "approve" | "allow";

export interface Policy {
  version: string;
  default: "approve";
  whenDestructiveHint: "approve";
  whenReadOnlyHint: ToolRule;
  tools: Record<string, ToolRule>;
}

export interface ToolFace {
  name: string;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
  };
}

const NAME = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * A missing file, a broken file, or a default of allow is refused.
 * Destructive tools always require approval. An unnamed tool requires approval.
 */
export function loadPolicy(text: string): Policy {
  let value: unknown;
  try {
    value = parseJsonStrict(text) as unknown;
  } catch (error) {
    if (error instanceof Error && error.message === "duplicate_key") throw new Error("policy_duplicate_key");
    throw new Error("policy_json");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("policy_shape");
  const record = value as Record<string, unknown>;
  if (typeof record.version !== "string" || record.version.length < 4) throw new Error("policy_version");
  if (record.default !== "approve") throw new Error("policy_default");
  if (record.whenDestructiveHint !== "approve") throw new Error("policy_destructive");
  if (record.whenReadOnlyHint !== "approve" && record.whenReadOnlyHint !== "allow") throw new Error("policy_read");
  const tools: Record<string, ToolRule> = {};
  if (record.tools !== undefined) {
    if (!record.tools || typeof record.tools !== "object" || Array.isArray(record.tools)) throw new Error("policy_tools");
    for (const [name, rule] of Object.entries(record.tools as Record<string, unknown>)) {
      if (!NAME.test(name)) throw new Error("policy_tool_name");
      if (rule !== "approve" && rule !== "allow") throw new Error("policy_tool_rule");
      tools[name] = rule;
    }
  }
  return {
    version: record.version,
    default: "approve",
    whenDestructiveHint: "approve",
    whenReadOnlyHint: record.whenReadOnlyHint,
    tools,
  };
}

/**
 * Annotations cannot grant an allow. A readOnlyHint is not a bypass.
 * A destructiveHint forces approval even when the policy names the tool as allow.
 * The only skip is an explicit allow for that tool name, and only when the
 * tool does not advertise itself as destructive.
 */
export function ruleFor(policy: Policy, tool: ToolFace): ToolRule {
  if (tool.annotations?.destructiveHint === true) return "approve";
  if (policy.tools[tool.name] === "allow") return "allow";
  return "approve";
}
