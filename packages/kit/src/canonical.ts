export { jcs as canonical, legacyCanonical, parseJsonStrict, CANON_JCS, CANON_LEGACY } from "@gatepass/receipt";
export type { CanonId } from "@gatepass/receipt";

export function actionDigestInput(action: {
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}): unknown {
  return {
    v: 1,
    firmId: action.firmId,
    agentId: action.agentId,
    permitId: action.permitId,
    tool: action.tool,
    args: action.args,
  };
}
