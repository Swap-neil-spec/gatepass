export type KillScope = "global" | `firm:${string}` | `agent:${string}` | `tool:${string}`;
export type KillState = "running" | "halted";
export type SpendResult = "spent" | "already_spent";

export interface ApprovalBlob {
  id: string;
  tenant: string;
  idempotencyKey: string;
  body: string;
  status: string;
}

export interface KillRecord {
  scope: string;
  state: KillState;
  actor: string;
  reason: string;
  at: string;
}

export interface StateStore {
  readonly backend: "memory" | "sqlite" | "postgres";
  ping(): Promise<void>;
  close(): Promise<void>;
  createApproval(req: ApprovalBlob): Promise<void>;
  getApproval(id: string): Promise<ApprovalBlob | null>;
  findApprovalByKey(tenant: string, idempotencyKey: string): Promise<ApprovalBlob | null>;
  resolveApproval(id: string, status: string, body: string): Promise<boolean>;
  spendReceipt(payloadHash: string, recordId: string): Promise<SpendResult>;
  isSpent(payloadHash: string): Promise<boolean>;
  isRevoked(payloadHash: string): Promise<boolean>;
  revoke(payloadHash: string, reason: string): Promise<void>;
  useNonce(nonce: string): Promise<boolean>;
  getKillSwitch(scope: string): Promise<KillState>;
  setKillSwitch(scope: string, state: KillState, actor: string, reason: string): Promise<KillRecord>;
  listKillRecords(): Promise<KillRecord[]>;
}

export class StoreUnavailableError extends Error {
  constructor(message = "store_unavailable") {
    super(message);
    this.name = "StoreUnavailableError";
  }
}
