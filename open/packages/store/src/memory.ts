import type { ApprovalBlob, KillRecord, KillState, SpendResult, StateStore } from "./types.js";

/** In-process store for tests. Not durable. */
export class MemoryStore implements StateStore {
  readonly backend = "memory" as const;
  private readonly approvals = new Map<string, ApprovalBlob>();
  private readonly keys = new Map<string, string>();
  private readonly spent = new Set<string>();
  private readonly revoked = new Set<string>();
  private readonly nonces = new Set<string>();
  private readonly kills = new Map<string, KillState>();
  private readonly killLog: KillRecord[] = [];
  private closed = false;

  async ping(): Promise<void> {
    if (this.closed) throw new Error("store_unavailable");
  }

  async close(): Promise<void> {
    this.closed = true;
  }

  async createApproval(req: ApprovalBlob): Promise<void> {
    await this.ping();
    this.approvals.set(req.id, { ...req });
    this.keys.set(`${req.tenant}\0${req.idempotencyKey}`, req.id);
  }

  async getApproval(id: string): Promise<ApprovalBlob | null> {
    await this.ping();
    return this.approvals.get(id) ?? null;
  }

  async findApprovalByKey(tenant: string, idempotencyKey: string): Promise<ApprovalBlob | null> {
    const id = this.keys.get(`${tenant}\0${idempotencyKey}`);
    return id ? this.getApproval(id) : null;
  }

  async resolveApproval(id: string, status: string, body: string): Promise<boolean> {
    await this.ping();
    const current = this.approvals.get(id);
    if (!current || current.status !== "pending") return false;
    this.approvals.set(id, { ...current, status, body });
    return true;
  }

  async spendReceipt(payloadHash: string, _recordId: string): Promise<SpendResult> {
    await this.ping();
    if (this.spent.has(payloadHash)) return "already_spent";
    this.spent.add(payloadHash);
    return "spent";
  }

  async isSpent(payloadHash: string): Promise<boolean> {
    await this.ping();
    return this.spent.has(payloadHash);
  }

  async isRevoked(payloadHash: string): Promise<boolean> {
    await this.ping();
    return this.revoked.has(payloadHash);
  }

  async revoke(payloadHash: string, _reason: string): Promise<void> {
    await this.ping();
    this.revoked.add(payloadHash);
  }

  async useNonce(nonce: string): Promise<boolean> {
    await this.ping();
    if (this.nonces.has(nonce)) return false;
    this.nonces.add(nonce);
    return true;
  }

  async getKillSwitch(scope: string): Promise<KillState> {
    await this.ping();
    if (this.kills.get("global") === "halted") return "halted";
    return this.kills.get(scope) ?? "running";
  }

  async setKillSwitch(scope: string, state: KillState, actor: string, reason: string): Promise<KillRecord> {
    await this.ping();
    this.kills.set(scope, state);
    const record = { scope, state, actor, reason, at: new Date().toISOString() };
    this.killLog.push(record);
    return record;
  }

  async listKillRecords(): Promise<KillRecord[]> {
    await this.ping();
    return [...this.killLog];
  }
}
