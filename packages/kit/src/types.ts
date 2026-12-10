export type Effect = "read" | "draft" | "send" | "close" | "delete" | "money" | "permission";

export type EffectDecision = "standing" | "require_approval" | "deny";

export type Basis = "standing_policy" | "approval" | "revocation" | "policy";

export type ReceiptResult =
  | "recorded"
  | "would_have_sent"
  | "would_have_closed"
  | "denied"
  | "escalated"
  | "revoked"
  | "executed";

export interface ToolRule {
  effect: Effect;
  decision?: EffectDecision;
}

export interface Policy {
  id: string;
  version: string;
  notes: string;
  approvalWindowSeconds: number;
  tools: Record<string, ToolRule>;
  effects: Record<Effect, EffectDecision>;
  advice: {
    appliesTo: Effect[];
    phrases: string[];
  };
  closeConfirmation: {
    tool: string;
    field: string;
    equals: true;
  };
}

export interface ActionCall {
  firmId: string;
  firmLabel: string;
  agentId: string;
  agentRole: string;
  agentVersion: string;
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}

export interface Permit {
  v: 1;
  id: string;
  firmId: string;
  agentId: string;
  taskClass: string;
  tools: string[];
  issuedAt: string;
  expiresAt: string;
  alg: "ed25519";
  publicKey: string;
  signature: string;
}

export interface Approval {
  v: 1;
  id: string;
  permitId: string;
  firmId: string;
  agentId: string;
  approverId: string;
  approverLabel: string;
  actionHash: string;
  decision: "approve" | "deny";
  decidedAt: string;
  expiresAt: string;
  alg: "ed25519";
  publicKey: string;
  signature: string;
}

export interface Revocation {
  v: 1;
  id: string;
  targetType: "permit" | "agent";
  targetId: string;
  firmId: string;
  reason: string;
  revokedAt: string;
  alg: "ed25519";
  publicKey: string;
  signature: string;
}

export interface Receipt {
  v: 1;
  id: string;
  synthetic: boolean;
  firmId: string;
  firmLabel: string;
  agentId: string;
  agentRole: string;
  agentVersion: string;
  permitId: string;
  permitExpiresAt: string;
  permitHash: string;
  action: string;
  caseRef: string;
  argsHash: string;
  actionHash: string;
  basis: Basis;
  approverRef: string | null;
  approverLabel: string | null;
  decidedAt: string | null;
  result: ReceiptResult;
  executedAt: string;
  prevHash: string | null;
  payloadHash: string;
  alg: "ed25519";
  publicKey: string;
  signature: string;
}

export type GateOutcome = "allow" | "deny" | "escalate";

export interface GateDecision {
  outcome: GateOutcome;
  reason: string;
  policyId: string;
  actionHash: string;
  ruleId?: string;
}

export interface EvaluateInput {
  now: string;
  policy: unknown;
  permit: Permit | null;
  action: ActionCall;
  approval?: Approval | null;
  revocations?: Revocation[];
  approverKeys?: Record<string, string>;
  systemClass?: "trading" | "payment" | "account_modification";
}
