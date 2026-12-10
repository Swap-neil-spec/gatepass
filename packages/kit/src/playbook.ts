import { isRestrictedSystemClass, type RestrictedSystemClass } from "./restricted.js";
import { isPlainObject, LOWER_ID, OPAQUE_ID, TOOL_NAME } from "./shape.js";

export type ToolRisk = "low" | "high";
export type ToolScope = "once" | "session" | "always";

export interface PlaybookTool {
  name: string;
  risk: ToolRisk;
  scope: ToolScope;
  systemClass?: RestrictedSystemClass;
}

export interface Playbook {
  id: string;
  name: string;
  version: string;
  policyId: string;
  retention: "json_csv";
  notes: string;
  approverIds: string[];
  tools: PlaybookTool[];
}

const SCOPES = new Set<ToolScope>(["once", "session", "always"]);

export function loadPlaybook(input: unknown): Playbook {
  if (!isPlainObject(input)) throw new Error("playbook_invalid");
  if (typeof input.id !== "string" || !OPAQUE_ID.test(input.id)) throw new Error("playbook_invalid");
  if (typeof input.name !== "string" || input.name.length < 3 || input.name.length > 80) throw new Error("playbook_invalid");
  if (typeof input.version !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.version)) throw new Error("playbook_invalid");
  if (typeof input.policyId !== "string" || !LOWER_ID.test(input.policyId)) throw new Error("playbook_invalid");
  if (input.retention !== "json_csv") throw new Error("playbook_invalid");
  if (typeof input.notes !== "string" || input.notes.length < 10) throw new Error("playbook_invalid");
  if (!Array.isArray(input.approverIds) || input.approverIds.length === 0) throw new Error("playbook_invalid");
  const approverIds = input.approverIds.map((id) => {
    if (typeof id !== "string" || !LOWER_ID.test(id)) throw new Error("playbook_invalid");
    return id;
  });
  if (!Array.isArray(input.tools) || input.tools.length === 0) throw new Error("playbook_invalid");
  const tools = input.tools.map((tool) => {
    if (!isPlainObject(tool)) throw new Error("playbook_invalid");
    if (typeof tool.name !== "string" || !TOOL_NAME.test(tool.name)) throw new Error("playbook_invalid");
    if (tool.risk !== "low" && tool.risk !== "high") throw new Error("playbook_invalid");
    if (typeof tool.scope !== "string" || !SCOPES.has(tool.scope as ToolScope)) throw new Error("playbook_invalid");
    const risk: ToolRisk = tool.risk;
    const scope = tool.scope as ToolScope;
    if (risk === "high" && scope === "always") throw new Error("playbook_invalid");
    if (tool.systemClass === undefined) return { name: tool.name, risk, scope };
    if (!isRestrictedSystemClass(tool.systemClass)) throw new Error("playbook_invalid");
    if (risk !== "high" || scope !== "once") throw new Error("playbook_invalid");
    return { name: tool.name, risk, scope, systemClass: tool.systemClass };
  });
  return {
    id: input.id,
    name: input.name,
    version: input.version,
    policyId: input.policyId,
    retention: "json_csv",
    notes: input.notes,
    approverIds,
    tools,
  };
}
