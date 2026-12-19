import pg from "pg";
import type { ApprovalBlob, KillRecord, KillState, SpendResult, StateStore } from "./types.js";
import { StoreUnavailableError } from "./types.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  tenant TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL,
  body TEXT NOT NULL,
  UNIQUE (tenant, idempotency_key)
);
CREATE TABLE IF NOT EXISTS spent_receipts (
  payload_hash TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  spent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS revoked (
  payload_hash TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  revoked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS nonces (
  nonce TEXT PRIMARY KEY,
  used_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS kill_switch (
  scope TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS kill_log (
  id BIGSERIAL PRIMARY KEY,
  scope TEXT NOT NULL,
  state TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

export class PostgresStore implements StateStore {
  readonly backend = "postgres" as const;
  private readonly pool: pg.Pool;
  private ready: Promise<void>;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 8 });
    this.ready = this.pool.query(SCHEMA).then(() => undefined);
  }

  async ping(): Promise<void> {
    try {
      await this.ready;
      await this.pool.query("SELECT 1");
    } catch {
      throw new StoreUnavailableError();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async createApproval(req: ApprovalBlob): Promise<void> {
    await this.ping();
    await this.pool.query("INSERT INTO approvals(id, tenant, idempotency_key, status, body) VALUES ($1, $2, $3, $4, $5)", [
      req.id,
      req.tenant,
      req.idempotencyKey,
      req.status,
      req.body,
    ]);
  }

  async getApproval(id: string): Promise<ApprovalBlob | null> {
    await this.ping();
    const result = await this.pool.query("SELECT id, tenant, idempotency_key, status, body FROM approvals WHERE id = $1", [id]);
    const row = result.rows[0] as { id: string; tenant: string; idempotency_key: string; status: string; body: string } | undefined;
    return row ? { id: row.id, tenant: row.tenant, idempotencyKey: row.idempotency_key, status: row.status, body: row.body } : null;
  }

  async findApprovalByKey(tenant: string, idempotencyKey: string): Promise<ApprovalBlob | null> {
    await this.ping();
    const result = await this.pool.query(
      "SELECT id, tenant, idempotency_key, status, body FROM approvals WHERE tenant = $1 AND idempotency_key = $2",
      [tenant, idempotencyKey],
    );
    const row = result.rows[0] as { id: string; tenant: string; idempotency_key: string; status: string; body: string } | undefined;
    return row ? { id: row.id, tenant: row.tenant, idempotencyKey: row.idempotency_key, status: row.status, body: row.body } : null;
  }

  async resolveApproval(id: string, status: string, body: string): Promise<boolean> {
    await this.ping();
    const result = await this.pool.query("UPDATE approvals SET status = $1, body = $2 WHERE id = $3 AND status = 'pending'", [status, body, id]);
    return (result.rowCount ?? 0) === 1;
  }

  async spendReceipt(payloadHash: string, recordId: string): Promise<SpendResult> {
    await this.ping();
    const result = await this.pool.query(
      "INSERT INTO spent_receipts(payload_hash, record_id, spent_at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING RETURNING payload_hash",
      [payloadHash, recordId],
    );
    return (result.rowCount ?? 0) === 1 ? "spent" : "already_spent";
  }

  async isSpent(payloadHash: string): Promise<boolean> {
    await this.ping();
    const result = await this.pool.query("SELECT 1 FROM spent_receipts WHERE payload_hash = $1", [payloadHash]);
    return (result.rowCount ?? 0) > 0;
  }

  async isRevoked(payloadHash: string): Promise<boolean> {
    await this.ping();
    const result = await this.pool.query("SELECT 1 FROM revoked WHERE payload_hash = $1", [payloadHash]);
    return (result.rowCount ?? 0) > 0;
  }

  async revoke(payloadHash: string, reason: string): Promise<void> {
    await this.ping();
    await this.pool.query("INSERT INTO revoked(payload_hash, reason, revoked_at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING", [
      payloadHash,
      reason,
    ]);
  }

  async useNonce(nonce: string): Promise<boolean> {
    await this.ping();
    const result = await this.pool.query("INSERT INTO nonces(nonce, used_at) VALUES ($1, now()) ON CONFLICT DO NOTHING RETURNING nonce", [nonce]);
    return (result.rowCount ?? 0) === 1;
  }

  async getKillSwitch(scope: string): Promise<KillState> {
    await this.ping();
    const global = await this.pool.query("SELECT state FROM kill_switch WHERE scope = 'global'");
    if (global.rows[0]?.state === "halted") return "halted";
    const row = await this.pool.query("SELECT state FROM kill_switch WHERE scope = $1", [scope]);
    return (row.rows[0]?.state as KillState | undefined) ?? "running";
  }

  async setKillSwitch(scope: string, state: KillState, actor: string, reason: string): Promise<KillRecord> {
    await this.ping();
    const at = new Date().toISOString();
    await this.pool.query(
      `INSERT INTO kill_switch(scope, state, actor, reason, at) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (scope) DO UPDATE SET state = excluded.state, actor = excluded.actor, reason = excluded.reason, at = excluded.at`,
      [scope, state, actor, reason, at],
    );
    await this.pool.query("INSERT INTO kill_log(scope, state, actor, reason, at) VALUES ($1, $2, $3, $4, $5)", [scope, state, actor, reason, at]);
    return { scope, state, actor, reason, at };
  }

  async listKillRecords(): Promise<KillRecord[]> {
    await this.ping();
    const result = await this.pool.query("SELECT scope, state, actor, reason, at FROM kill_log ORDER BY id");
    return result.rows.map((row: { scope: string; state: KillState; actor: string; reason: string; at: Date | string }) => ({
      scope: row.scope,
      state: row.state,
      actor: row.actor,
      reason: row.reason,
      at: typeof row.at === "string" ? row.at : row.at.toISOString(),
    }));
  }
}
