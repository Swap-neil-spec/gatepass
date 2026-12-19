import Database from "better-sqlite3";
import type { ApprovalBlob, KillRecord, KillState, SpendResult, StateStore } from "./types.js";
import { StoreUnavailableError } from "./types.js";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  tenant TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL,
  body TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS approvals_key ON approvals(tenant, idempotency_key);
CREATE TABLE IF NOT EXISTS spent_receipts (
  payload_hash TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  spent_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS revoked (
  payload_hash TEXT PRIMARY KEY,
  reason TEXT NOT NULL,
  revoked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS nonces (
  nonce TEXT PRIMARY KEY,
  used_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kill_switch (
  scope TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kill_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL,
  state TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  at TEXT NOT NULL
);
`;

export class SqliteStore implements StateStore {
  readonly backend = "sqlite" as const;
  private readonly db: Database.Database;

  constructor(path: string) {
    this.db = new Database(path);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("busy_timeout = 5000");
    this.db.exec(SCHEMA);
  }

  async ping(): Promise<void> {
    try {
      this.db.prepare("SELECT 1").get();
    } catch {
      throw new StoreUnavailableError();
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async createApproval(req: ApprovalBlob): Promise<void> {
    await this.ping();
    this.db
      .prepare("INSERT INTO approvals(id, tenant, idempotency_key, status, body) VALUES (?, ?, ?, ?, ?)")
      .run(req.id, req.tenant, req.idempotencyKey, req.status, req.body);
  }

  async getApproval(id: string): Promise<ApprovalBlob | null> {
    await this.ping();
    const row = this.db.prepare("SELECT id, tenant, idempotency_key, status, body FROM approvals WHERE id = ?").get(id) as
      | { id: string; tenant: string; idempotency_key: string; status: string; body: string }
      | undefined;
    return row ? { id: row.id, tenant: row.tenant, idempotencyKey: row.idempotency_key, status: row.status, body: row.body } : null;
  }

  async findApprovalByKey(tenant: string, idempotencyKey: string): Promise<ApprovalBlob | null> {
    await this.ping();
    const row = this.db
      .prepare("SELECT id, tenant, idempotency_key, status, body FROM approvals WHERE tenant = ? AND idempotency_key = ?")
      .get(tenant, idempotencyKey) as { id: string; tenant: string; idempotency_key: string; status: string; body: string } | undefined;
    return row ? { id: row.id, tenant: row.tenant, idempotencyKey: row.idempotency_key, status: row.status, body: row.body } : null;
  }

  async resolveApproval(id: string, status: string, body: string): Promise<boolean> {
    await this.ping();
    const result = this.db.prepare("UPDATE approvals SET status = ?, body = ? WHERE id = ? AND status = 'pending'").run(status, body, id);
    return result.changes === 1;
  }

  async spendReceipt(payloadHash: string, recordId: string): Promise<SpendResult> {
    await this.ping();
    const result = this.db
      .prepare("INSERT INTO spent_receipts(payload_hash, record_id, spent_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .run(payloadHash, recordId, new Date().toISOString());
    return result.changes === 1 ? "spent" : "already_spent";
  }

  async isSpent(payloadHash: string): Promise<boolean> {
    await this.ping();
    return Boolean(this.db.prepare("SELECT 1 FROM spent_receipts WHERE payload_hash = ?").get(payloadHash));
  }

  async isRevoked(payloadHash: string): Promise<boolean> {
    await this.ping();
    return Boolean(this.db.prepare("SELECT 1 FROM revoked WHERE payload_hash = ?").get(payloadHash));
  }

  async revoke(payloadHash: string, reason: string): Promise<void> {
    await this.ping();
    this.db
      .prepare("INSERT INTO revoked(payload_hash, reason, revoked_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .run(payloadHash, reason, new Date().toISOString());
  }

  async useNonce(nonce: string): Promise<boolean> {
    await this.ping();
    const result = this.db.prepare("INSERT INTO nonces(nonce, used_at) VALUES (?, ?) ON CONFLICT DO NOTHING").run(nonce, new Date().toISOString());
    return result.changes === 1;
  }

  async getKillSwitch(scope: string): Promise<KillState> {
    await this.ping();
    const global = this.db.prepare("SELECT state FROM kill_switch WHERE scope = 'global'").get() as { state: KillState } | undefined;
    if (global?.state === "halted") return "halted";
    const row = this.db.prepare("SELECT state FROM kill_switch WHERE scope = ?").get(scope) as { state: KillState } | undefined;
    return row?.state ?? "running";
  }

  async setKillSwitch(scope: string, state: KillState, actor: string, reason: string): Promise<KillRecord> {
    await this.ping();
    const at = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO kill_switch(scope, state, actor, reason, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(scope) DO UPDATE SET state = excluded.state, actor = excluded.actor, reason = excluded.reason, at = excluded.at",
      )
      .run(scope, state, actor, reason, at);
    this.db.prepare("INSERT INTO kill_log(scope, state, actor, reason, at) VALUES (?, ?, ?, ?, ?)").run(scope, state, actor, reason, at);
    return { scope, state, actor, reason, at };
  }

  async listKillRecords(): Promise<KillRecord[]> {
    await this.ping();
    return this.db.prepare("SELECT scope, state, actor, reason, at FROM kill_log ORDER BY id").all() as KillRecord[];
  }
}
