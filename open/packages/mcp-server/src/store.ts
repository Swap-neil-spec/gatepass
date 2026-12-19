import { timingSafeEqual } from "node:crypto";
import {
  actionHash,
  argsHash,
  hashToken,
  issueDecision,
  randomBytes,
  randomId,
  verifyDecision,
  type DecisionRecord,
  type ExactAction,
  type Verdict,
} from "@gatepass/receipt";
import type { StateStore } from "@gatepass/store";
import type { ServerConfig } from "./config.js";
import { passkeyBinding, toB64url, verifyPasskeyAssertion, type PostedAssertion } from "./passkey.js";

export type RequestStatus = "pending" | "approved" | "denied" | "declined" | "cancelled" | "expired" | "rejected";

export interface ApprovalRequest {
  id: string;
  tenant: string;
  idempotencyKey: string;
  action: ExactAction;
  caseRef: string;
  approverLabel: string;
  actionHash: string;
  argsCanonicalHash: string;
  nonce: Uint8Array;
  tokenHash: string;
  status: RequestStatus;
  createdAt: number;
  expiresAt: number;
  record: DecisionRecord | null;
  verdict: Verdict | null;
  nonceUsed: boolean;
}

export type BeginResult =
  | { kind: "created"; request: ApprovalRequest; token: string; url: string }
  | { kind: "existing"; request: ApprovalRequest }
  | { kind: "drift"; request: ApprovalRequest }
  | { kind: "limited" };

export class ApprovalStore {
  private readonly byId = new Map<string, ApprovalRequest>();
  private readonly byKey = new Map<string, string>();
  private readonly waiters = new Map<string, Set<(request: ApprovalRequest) => void>>();
  private readonly recent = new Map<string, number[]>();
  private readonly revoked = new Set<string>();
  private readonly usedRounds = new Set<string>();
  private readonly devices = new Map<string, { publicKey: string; approverId: string }>();

  constructor(private readonly config: ServerConfig, private readonly state?: StateStore) {}

  begin(input: {
    tenant: string;
    idempotencyKey: string;
    action: ExactAction;
    caseRef: string;
    approverLabel: string;
  }): BeginResult {
    let hashed: string;
    let argsHashed: string;
    try {
      hashed = actionHash(input.action);
      argsHashed = argsHash(input.action.args);
    } catch {
      throw new Error("arguments");
    }
    const key = `${input.tenant}\0${input.idempotencyKey}`;
    const existingId = this.byKey.get(key);
    if (existingId) {
      const existing = this.byId.get(existingId);
      if (!existing) throw new Error("missing");
      this.expire(existing);
      if (existing.actionHash !== hashed || existing.argsCanonicalHash !== argsHashed) return { kind: "drift", request: existing };
      return { kind: "existing", request: existing };
    }
    if (!this.takeSlot(input.tenant)) return { kind: "limited" };
    const id = randomId("apr");
    const token = toB64url(randomBytes(32));
    const nonce = randomBytes(32);
    const request: ApprovalRequest = {
      id,
      tenant: input.tenant,
      idempotencyKey: input.idempotencyKey,
      action: input.action,
      caseRef: input.caseRef,
      approverLabel: input.approverLabel,
      actionHash: hashed,
      argsCanonicalHash: argsHashed,
      nonce,
      tokenHash: hashToken(token),
      status: "pending",
      createdAt: Date.now(),
      expiresAt: Date.now() + this.config.approvalWindowMs,
      record: null,
      verdict: null,
      nonceUsed: false,
    };
    this.byId.set(id, request);
    this.byKey.set(key, id);
    if (this.state) {
      void this.state.createApproval({
        id,
        tenant: input.tenant,
        idempotencyKey: input.idempotencyKey,
        status: "pending",
        body: serializeRequest(request),
      });
    }
    return { kind: "created", request, token, url: this.approvalUrl(id, token) };
  }

  get(id: string): ApprovalRequest | null {
    const request = this.byId.get(id);
    if (!request) return null;
    this.expire(request);
    return request;
  }

  findByKey(tenant: string, idempotencyKey: string): ApprovalRequest | null {
    const id = this.byKey.get(`${tenant}\0${idempotencyKey}`);
    return id ? this.get(id) : null;
  }

  readForApprover(id: string, token: string): ApprovalRequest | null {
    const request = this.get(id);
    if (!request || !tokenMatches(request.tokenHash, token)) return null;
    return request;
  }

  async wait(id: string, signal: AbortSignal, timeoutMs: number): Promise<ApprovalRequest | null> {
    const current = this.get(id);
    if (!current) return null;
    if (current.status !== "pending") return current;
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        this.waiters.get(id)?.delete(finishWait);
        resolve(this.get(id));
      };
      const finishWait = () => finish();
      const timer = setTimeout(finish, Math.max(1, timeoutMs));
      signal.addEventListener("abort", finish, { once: true });
      const set = this.waiters.get(id) ?? new Set();
      set.add(finishWait);
      this.waiters.set(id, set);
      const again = this.get(id);
      if (again && again.status !== "pending") finish();
    });
  }

  decline(id: string, tenant: string): ApprovalRequest | null {
    const request = this.get(id);
    if (!request || request.tenant !== tenant || request.status !== "pending") return request;
    request.status = "declined";
    this.wake(request);
    return request;
  }

  cancel(id: string, tenant: string): ApprovalRequest | null {
    const request = this.get(id);
    if (!request || request.tenant !== tenant || request.status !== "pending") return request;
    request.status = "cancelled";
    this.wake(request);
    return request;
  }

  complete(input: {
    id: string;
    token: string;
    decision: "approve" | "deny";
    approverId: string;
    approverLabel: string;
    assertion: PostedAssertion;
  }): { ok: true; request: ApprovalRequest } | { ok: false; error: "not_found" | "token" | "expired" | "replay" | "passkey" | "drift" } {
    const request = this.byId.get(input.id);
    if (!request) return { ok: false, error: "not_found" };
    if (!tokenMatches(request.tokenHash, input.token)) return { ok: false, error: "token" };
    this.expire(request);
    if (request.status === "expired") return { ok: false, error: "expired" };
    if (request.nonceUsed || request.status === "approved" || request.status === "denied" || request.status === "rejected") {
      return { ok: false, error: "replay" };
    }
    if (request.status !== "pending") return { ok: false, error: "replay" };
    const known = this.devices.get(input.assertion.credentialId);
    if (known && (known.publicKey !== input.assertion.publicKey || known.approverId !== input.approverId)) {
      return { ok: false, error: "passkey" };
    }
    const binding = passkeyBinding(this.config.approverUrl);
    const signed = verifyPasskeyAssertion({
      assertion: input.assertion,
      action: request.action,
      nonce: request.nonce,
      origin: binding.origin,
      rpId: binding.rpId,
    });
    if (!signed) return { ok: false, error: "passkey" };
    request.nonceUsed = true;
    this.devices.set(input.assertion.credentialId, { publicKey: input.assertion.publicKey, approverId: input.approverId });
    const record = issueDecision({
      id: randomId("rec"),
      receiptId: randomId("rcpt"),
      action: request.action,
      caseRef: request.caseRef,
      approverId: input.approverId,
      approverLabel: input.approverLabel,
      decision: input.decision,
      at: new Date().toISOString(),
      privateKey: this.config.signingKey,
      namespaceId: this.config.namespaceId,
      profileId: this.config.profileId,
      playbookId: this.config.playbookId,
      playbookVersion: this.config.playbookVersion,
      policyId: this.config.policyId,
      policyVersion: this.config.policyVersion,
      presence: "webauthn_local",
    });
    request.record = record;
    request.approverLabel = input.approverLabel;
    const verdict = verifyDecision(record, { args: request.action.args, revokedPayloads: [...this.revoked] });
    request.verdict = verdict.status;
    request.status = verdict.status === "Rejected" ? "rejected" : input.decision === "approve" ? "approved" : "denied";
    if (this.state) void this.state.resolveApproval(request.id, request.status, serializeRequest(request));
    this.wake(request);
    return { ok: true, request };
  }

  consumeRound(jti: string): boolean {
    if (!/^[A-Za-z0-9_-]{8,80}$/.test(jti) || this.usedRounds.has(jti)) return false;
    this.usedRounds.add(jti);
    if (this.state) void this.state.useNonce(jti);
    return true;
  }

  revoke(payloadHash: string): void {
    this.revoked.add(payloadHash);
    if (this.state) void this.state.revoke(payloadHash, "revoked");
    for (const request of this.byId.values()) {
      if (request.record?.payloadHash === payloadHash && request.verdict === "Valid") request.verdict = "Revoked";
    }
  }

  check(record: unknown, args?: Record<string, unknown>): ReturnType<typeof verifyDecision> {
    return verifyDecision(record, { args, revokedPayloads: [...this.revoked] });
  }

  private approvalUrl(id: string, token: string): string {
    const page = new URL(this.config.approverUrl);
    const callback = `${this.config.publicBase}/v1/approvals/${id}`;
    page.hash = new URLSearchParams({ v: "1", id, token, callback }).toString();
    return page.href;
  }

  private expire(request: ApprovalRequest): void {
    if (request.status === "pending" && Date.now() >= request.expiresAt) {
      request.status = "expired";
      this.wake(request);
    }
  }

  private wake(request: ApprovalRequest): void {
    const set = this.waiters.get(request.id);
    if (!set) return;
    for (const notify of set) notify(request);
    this.waiters.delete(request.id);
  }

  private takeSlot(tenant: string): boolean {
    const now = Date.now();
    const stamps = (this.recent.get(tenant) ?? []).filter((stamp) => now - stamp < 60_000);
    if (stamps.length >= this.config.newRequestLimit) {
      this.recent.set(tenant, stamps);
      return false;
    }
    stamps.push(now);
    this.recent.set(tenant, stamps);
    return true;
  }
}

function serializeRequest(request: ApprovalRequest): string {
  return JSON.stringify({
    ...request,
    nonce: Buffer.from(request.nonce).toString("hex"),
  });
}

function tokenMatches(expectedHash: string, token: string): boolean {
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
