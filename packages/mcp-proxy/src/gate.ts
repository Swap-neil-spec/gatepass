import { randomBytes } from "node:crypto";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn as spawnProcess } from "node:child_process";
import {
  actionHash,
  base64urlDecode,
  canonical,
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  DEMO_AUDITOR_PUBLIC_KEY,
  demoApproverKeys,
  demoPrivateKey,
  digest,
  evaluate,
  isWebAuthnProof,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  parsePolicy,
  revokeDecisionRecord,
  safeEqual,
  verifyDecisionRecord,
  verifyWebAuthnAssertion,
  webauthnChallenge,
  type DecisionRecordDoc,
  type Permit,
  type WebAuthnProof,
} from "@gatepass/kit";
import { approverDirectory, loadApproverKey, type LocalApprover } from "./approver-key.js";
import { startApprovalServer, type ApprovalServer } from "./approval-server.js";
import { briefFor, recordVerdict, type RoleBrief } from "./brief.js";
import { parseAttestation } from "./cose.js";
import { verifyUrls } from "./link.js";
import { classificationLine, moneyFieldNames, type MoneyTool } from "./money.js";
import {
  AGENT_ID,
  DEFAULT_RISKY_TOOLS,
  FIRM_ID,
  FIRM_LABEL,
  NAMESPACE_ID,
  PLAYBOOK_ID,
  POLICY_ID,
  PROFILE_ID,
} from "./names.js";
import { policyDocument, toolNameOk } from "./policy.js";

const CASE_REF = /^[A-Z0-9-]{4,32}$/;
const CLOCK = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const REF_KEYS = ["caseRef", "orderRef", "transferRef", "reference"] as const;
const MAX_ARGS_CHARS = 8_192;
const APPROVAL_WINDOW_MS = 300_000;

export interface ProxyGateOptions {
  riskyTools?: readonly string[];
  quietTools?: readonly string[];
  defaultDeny?: boolean;
  noDefaultDeny?: boolean;
  /** When set, only a passkey can approve. The key file cannot. */
  passkeyOnly?: boolean;
  sample?: boolean;
  keyDir?: string;
  listen?: boolean;
  openBrowser?: boolean;
  clock?: () => string;
  agentId?: string;
  firmId?: string;
  firmLabel?: string;
}

export interface ReviewInput {
  tool: string;
  args: Record<string, unknown>;
  now: string;
  decision?: "approve" | "deny";
  actionHash?: string;
  nonce?: string;
}

export interface ReviewResult {
  status: "challenge" | "approved" | "denied";
  reason: string;
  message: string;
  record: DecisionRecordDoc | null;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
  forwardArgs: Record<string, unknown> | null;
  humanUrl: string | null;
  argsText: string | null;
}

export interface HoldResult {
  ok: boolean;
  message: string;
  record: DecisionRecordDoc | null;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
}

export interface PendingView {
  id: string;
  nonce: string;
  tool: string;
  args: Record<string, unknown>;
  clean: Record<string, unknown>;
  actionHash: string;
  expiresAt: string;
}

export interface ProxyGate {
  risky(tool: string): boolean;
  review(input: ReviewInput): ReviewResult;
  hold(record: unknown, now: string): HoldResult;
  noteTools(tools: readonly { name: string; inputSchema?: unknown }[]): { line: string | null };
  armDefaultDeny(): void;
  sessionSecret(): string;
  listPending(secret: string): PendingView[] | null;
  submit(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
  enroll(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
  passkeyIds(secret: string): string[] | null;
  page(): { origin: string; secret: string; url: string } | null;
  ready: Promise<void>;
  close(): void;
  keyPath(): string | null;
}

interface BoundArgs {
  bound: Record<string, unknown>;
  caseRef: string;
}

interface StoredPasskey {
  credentialId: string;
  publicKey: string;
  alg: "ES256" | "Ed25519";
}

type SignerMethod = "sample" | "webauthn" | "ed25519";

interface Pending {
  id: string;
  nonce: string;
  hash: string;
  tool: string;
  clean: Record<string, unknown>;
  bound: Record<string, unknown>;
  caseRef: string;
  expiresAt: number;
  state: "open" | "approved" | "denied" | "used";
  method: SignerMethod | null;
  proof: WebAuthnProof | null;
  decidedAt: string | null;
  announced: boolean;
}

interface ActionBody {
  firmId: string;
  firmLabel: string;
  agentId: string;
  agentRole: string;
  agentVersion: string;
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}

export function createProxyGate(options: ProxyGateOptions = {}): ProxyGate {
  const riskyTools = new Set(options.riskyTools ?? DEFAULT_RISKY_TOOLS);
  const quietTools = new Set(options.quietTools ?? []);
  const defaultDeny = options.defaultDeny === true;
  const noDefaultDeny = options.noDefaultDeny === true;
  const passkeyOnly = options.passkeyOnly === true;
  const sample = options.sample === true;
  const local: LocalApprover | null = sample ? null : loadApproverKey(approverDirectory(options.keyDir));
  const open = new Map<string, Pending>();
  const byId = new Map<string, Pending>();
  const used = new Set<string>();
  const schemas = new Map<string, string[]>();
  const permits = new Map<string, Permit>();
  const clock = options.clock ?? (() => new Date().toISOString());
  const sessionSecret = randomBytes(32).toString("hex");
  const passkeys: StoredPasskey[] = local ? readPasskeys(join(local.directory, "passkeys.json")) : [];
  const agentId = options.agentId ?? AGENT_ID;
  const firmId = options.firmId ?? FIRM_ID;
  const firmLabel = options.firmLabel ?? FIRM_LABEL;
  let head: string | null = null;
  let seq = 1;
  let autoDeny = false;
  let classifiedLine = "";
  const server: ApprovalServer | null = options.listen === true
    ? startApprovalServer({
        list: (secret) => (secretOk(secret) ? { items: listOpen(), passkeyOnly } : null),
        passkeyIds: (secret) => (secretOk(secret) ? passkeys.map((item) => item.credentialId) : null),
        submit: (secret, body) => submit(secret, body),
        enroll: (secret, body) => enroll(secret, body),
      })
    : null;

  function secretOk(secret: string): boolean {
    return safeEqual(secret, sessionSecret);
  }

  function nextId(prefix: string): string {
    const id = `${prefix}_${seq}`;
    seq += 1;
    return id;
  }

  function risky(tool: string): boolean {
    if (quietTools.has(tool)) return false;
    if (defaultDeny || autoDeny) return true;
    if (riskyTools.has(tool)) return true;
    const fields = schemas.get(tool);
    if (!fields) return true;
    return fields.length > 0;
  }

  function noteTools(tools: readonly { name: string; inputSchema?: unknown }[]): { line: string | null } {
    const next = new Map<string, string[]>();
    const found: MoneyTool[] = [];
    for (const tool of tools) {
      if (!tool || typeof tool.name !== "string") continue;
      const fields = moneyFieldNames(tool.inputSchema);
      next.set(tool.name, fields);
      if (fields.length > 0 && !quietTools.has(tool.name)) found.push({ name: tool.name, fields });
    }
    schemas.clear();
    for (const [name, fields] of next) schemas.set(name, fields);
    if (found.length > 0 && !noDefaultDeny) autoDeny = true;
    const line = found.length > 0 ? classificationLine(found, autoDeny) : null;
    if (!line || line === classifiedLine) return { line: null };
    classifiedLine = line;
    return { line };
  }

  function review(input: ReviewInput): ReviewResult {
    try {
      return reviewInner(input);
    } catch {
      return plain("denied", "gate_error", "The gate could not sign this call. The tool was not run.");
    }
  }

  function reviewInner(input: ReviewInput): ReviewResult {
    if (!CLOCK.test(input.now)) {
      return plain("denied", "clock_invalid", "The clock value is not UTC ISO-8601 with milliseconds. The tool was not run.");
    }
    if (input.decision !== undefined || input.actionHash !== undefined || input.nonce !== undefined) {
      return plain("denied", "in_band", "Approval does not travel on the tool call. The tool was not run.");
    }
    let encoded = "";
    try {
      encoded = JSON.stringify(input.args);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }
    if (encoded.length > MAX_ARGS_CHARS) {
      return plain("denied", "too_large", "These arguments are too large. The tool was not run.");
    }
    if (!toolNameOk(input.tool)) {
      return plain(
        "denied",
        "tool_name",
        "This tool name cannot be recorded. Use letters, digits, and underscores, 2 to 64 characters. The tool was not run.",
      );
    }
    let bound: BoundArgs;
    try {
      bound = bindArgs(input.tool, input.args);
      canonical(bound.bound);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }
    const day = input.now.slice(0, 10);
    const document = policyDocument(input.tool, risky(input.tool), day);
    const policy = parsePolicy(document);
    const permit = permitFor(input.tool, input.now, policy);
    const action: ActionBody = {
      firmId,
      firmLabel,
      agentId,
      agentRole: "agent",
      agentVersion: "v1.0",
      permitId: permit.id,
      tool: input.tool,
      args: bound.bound,
    };
    let hashed = "";
    try {
      hashed = actionHash(action);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }
    if (!risky(input.tool)) {
      const standing = evaluate({ now: input.now, policy, permit, action, approverKeys: approverDirectoryKeys() });
      if (standing.outcome !== "allow") {
        return signed(input, bound, permit, action, policy, null, null, null, "denied", "denied", standing.reason, false);
      }
      return signed(input, bound, permit, action, policy, null, null, null, "recorded", "approved", "standing_policy", true);
    }
    if (used.has(hashed)) {
      return plain("denied", "replay", "That approval was already used. The tool was not run.");
    }
    const pending = open.get(hashed);
    const nowMs = Date.parse(input.now);
    if (pending && nowMs >= pending.expiresAt && pending.state !== "used") {
      open.delete(hashed);
      byId.delete(pending.id);
      return plain("denied", "expired", "That approval expired. Start again and approve within 5 minutes. The tool was not run.");
    }
    if (pending?.state === "approved") {
      pending.state = "used";
      used.add(hashed);
      open.delete(hashed);
      return signed(
        input,
        bound,
        permit,
        action,
        policy,
        pending.method,
        pending.proof,
        pending.decidedAt,
        "would_have_sent",
        "approved",
        "approved",
        true,
      );
    }
    if (pending?.state === "denied") {
      pending.state = "used";
      used.add(hashed);
      open.delete(hashed);
      return signed(input, bound, permit, action, policy, pending.method, null, pending.decidedAt, "denied", "denied", "denied", false);
    }
    if (pending?.state === "open") return challenge(input, bound, pending);
    for (const other of open.values()) {
      if (other.state === "approved" && other.tool === input.tool && other.caseRef === bound.caseRef && other.hash !== hashed) {
        const mismatch = signed(input, bound, permit, action, policy, null, null, null, "denied", "denied", "args_mismatch", false);
        return { ...mismatch, reason: "args_mismatch", message: `The approval does not match these arguments. ${input.tool} was not run. Record ${mismatch.record?.id ?? "none"}.` };
      }
    }
    const created = createPending(input.tool, input.args, bound, hashed, nowMs);
    return challenge(input, bound, created);
  }

  function createPending(tool: string, clean: Record<string, unknown>, bound: BoundArgs, hashed: string, nowMs: number): Pending {
    const pending: Pending = {
      id: randomBytes(16).toString("hex"),
      nonce: randomBytes(16).toString("hex"),
      hash: hashed,
      tool,
      clean,
      bound: bound.bound,
      caseRef: bound.caseRef,
      expiresAt: nowMs + APPROVAL_WINDOW_MS,
      state: "open",
      method: null,
      proof: null,
      decidedAt: null,
      announced: false,
    };
    open.set(hashed, pending);
    byId.set(pending.id, pending);
    return pending;
  }

  function challenge(input: ReviewInput, bound: BoundArgs, pending: Pending): ReviewResult {
    const link = pageUrl();
    if (link && options.openBrowser === true && !pending.announced) {
      pending.announced = true;
      openInBrowser(link);
    }
    return {
      status: "challenge",
      reason: "needs_human",
      message: `Needs a person. ${input.tool} was not run. Approve on this computer, then call again with the same arguments.`,
      record: null,
      brief: null,
      verifyUrl: null,
      localUrl: null,
      forwardArgs: null,
      humanUrl: link,
      argsText: JSON.stringify(bound.bound),
    };
  }

  function submit(secret: string, body: Record<string, unknown>): { ok: boolean; message: string } {
    if (!secretOk(secret)) return { ok: false, message: "This approval link is not valid." };
    const id = body.id;
    const nonce = body.nonce;
    const decision = body.decision;
    const method = body.method;
    if (typeof id !== "string" || typeof nonce !== "string") {
      return { ok: false, message: "This approval link is not valid." };
    }
    if (decision !== "approve" && decision !== "deny") {
      return { ok: false, message: "Choose approve or deny." };
    }
    const pending = byId.get(id);
    if (!pending || pending.state !== "open") {
      return { ok: false, message: "That call is no longer waiting." };
    }
    if (!safeEqual(nonce, pending.nonce)) {
      return { ok: false, message: "The approval nonce does not match this call. The tool was not run." };
    }
    const now = clock();
    if (!CLOCK.test(now) || Date.parse(now) >= pending.expiresAt) {
      return { ok: false, message: "That approval expired. Start again and approve within 5 minutes." };
    }
    if (decision === "deny") {
      const denyMethod: SignerMethod = sample ? "sample" : "ed25519";
      pending.state = "denied";
      pending.method = denyMethod;
      pending.decidedAt = now;
      return { ok: true, message: "Denied. The tool will not run." };
    }
    if (method !== "webauthn" && method !== "ed25519" && method !== "sample") {
      return { ok: false, message: "Choose how to sign this approval." };
    }
    if (passkeyOnly && method === "ed25519") {
      return { ok: false, message: "This computer accepts a passkey only. The key file cannot approve." };
    }
    if (!methodAllowed(method)) return { ok: false, message: "This approval cannot be signed that way." };
    if (method === "webauthn") {
      const proof = proofFromAssertion(body.assertion, pending.hash);
      if (!proof.ok) return { ok: false, message: proof.message };
      pending.proof = proof.proof;
    }
    pending.state = "approved";
    pending.method = method;
    pending.decidedAt = now;
    return {
      ok: true,
      message: method === "webauthn"
        ? "Approved with a passkey. Call the tool again with the same arguments."
        : "Approved. Call the tool again with the same arguments.",
    };
  }

  function enroll(secret: string, body: Record<string, unknown>): { ok: boolean; message: string } {
    if (sample || !local) return { ok: false, message: "A passkey is not used for this Sample record." };
    if (!secretOk(secret)) return { ok: false, message: "This approval link is not valid." };
    const pending = typeof body.id === "string" ? byId.get(body.id) : undefined;
    if (!pending || pending.state !== "open" || typeof body.nonce !== "string" || !safeEqual(body.nonce, pending.nonce)) {
      return { ok: false, message: "That call is no longer waiting." };
    }
    if (typeof body.clientDataJSON !== "string" || typeof body.attestationObject !== "string" || typeof body.credentialId !== "string") {
      return { ok: false, message: "The passkey enrollment could not be read." };
    }
    const clientBytes = base64urlDecode(body.clientDataJSON);
    const attestation = base64urlDecode(body.attestationObject);
    if (!clientBytes || !attestation) return { ok: false, message: "The passkey enrollment could not be read." };
    let client: { type?: unknown; challenge?: unknown; origin?: unknown };
    try {
      client = JSON.parse(new TextDecoder().decode(clientBytes)) as { type?: unknown; challenge?: unknown; origin?: unknown };
    } catch {
      return { ok: false, message: "The passkey enrollment could not be read." };
    }
    if (client.type !== "webauthn.create" || client.challenge !== webauthnChallenge(pending.hash)) {
      return { ok: false, message: "The passkey was not bound to this call." };
    }
    if (typeof client.origin !== "string" || !origins().includes(client.origin)) {
      return { ok: false, message: "The passkey was not created on this page." };
    }
    const parsed = parseAttestation(attestation);
    if (!parsed || parsed.credentialId !== body.credentialId) {
      return { ok: false, message: "The passkey could not be stored." };
    }
    const next = passkeys.filter((item) => item.credentialId !== parsed.credentialId);
    next.push(parsed);
    passkeys.splice(0, passkeys.length, ...next);
    writePasskeys(join(local.directory, "passkeys.json"), passkeys);
    return { ok: true, message: "Passkey stored on this computer." };
  }

  function proofFromAssertion(value: unknown, hashed: string): { ok: true; proof: WebAuthnProof } | { ok: false; message: string } {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return { ok: false, message: "The passkey assertion could not be read." };
    }
    const assertion = value as Record<string, unknown>;
    const stored = passkeys.find((item) => item.credentialId === assertion.credentialId);
    if (!stored || typeof assertion.authenticatorData !== "string" || typeof assertion.clientDataJSON !== "string" || typeof assertion.signature !== "string") {
      return {
        ok: false,
        message: passkeyOnly
          ? "This passkey is not enrolled. Create one on this page."
          : "This passkey is not enrolled. Create one on this page, or approve with the key on this computer.",
      };
    }
    const proof: WebAuthnProof = {
      credentialId: stored.credentialId,
      authenticatorData: assertion.authenticatorData,
      clientDataJSON: assertion.clientDataJSON,
      signature: assertion.signature,
      publicKey: stored.publicKey,
      alg: stored.alg,
    };
    if (!isWebAuthnProof(proof)) return { ok: false, message: "The passkey assertion could not be read." };
    const checked = verifyWebAuthnAssertion(proof, hashed, { origins: origins(), requireSignature: true });
    if (!checked.ok) return { ok: false, message: "The passkey signature does not match this call." };
    return { ok: true, proof };
  }

  function methodAllowed(method: SignerMethod): boolean {
    if (sample) return method === "sample";
    if (passkeyOnly) return method === "webauthn";
    return method === "ed25519" || method === "webauthn";
  }

  function signed(
    input: ReviewInput,
    bound: BoundArgs,
    permit: Permit,
    action: ActionBody,
    policy: ReturnType<typeof parsePolicy>,
    method: SignerMethod | null,
    proof: WebAuthnProof | null,
    decidedAt: string | null,
    result: "recorded" | "would_have_sent" | "denied" | "escalated",
    status: "approved" | "denied",
    reason: string,
    forward: boolean,
  ): ReviewResult {
    let approval: ReturnType<typeof issueApproval> | null = null;
    if (method && decidedAt) {
      const approver = approverFor(method);
      approval = issueApproval({
        id: nextId("ap"),
        action,
        permit,
        approverId: approver.id,
        approverLabel: approver.label,
        decision: result === "denied" ? "deny" : "approve",
        decidedAt,
        approvalWindowSeconds: policy.approvalWindowSeconds,
        privateKey: approver.privateKey,
      });
      const decided = evaluate({
        now: input.now,
        policy,
        permit,
        action,
        approval,
        approverKeys: approverDirectoryKeys(),
      });
      if (result !== "denied" && decided.outcome !== "allow") {
        return plain("denied", decided.reason, `The approval was not accepted. ${input.tool} was not run.`);
      }
    }
    const receipt = issueReceipt({
      id: nextId("rc"),
      policy,
      action,
      permit,
      approval,
      approverKeys: approverDirectoryKeys(),
      now: input.now,
      result,
      prevHash: null,
      synthetic: sample,
      caseRef: bound.caseRef,
      auditorPrivateKey: envelopeKey(),
    });
    const presence = presenceFor(method, result);
    const record = issueDecisionRecord({
      id: nextId("dr"),
      receipt,
      namespaceId: NAMESPACE_ID,
      profileId: PROFILE_ID,
      playbookId: PLAYBOOK_ID,
      playbookVersion: input.now.slice(0, 10),
      policyId: POLICY_ID,
      policyVersion: input.now.slice(0, 10),
      prevHash: head,
      presence,
      signer: method ?? undefined,
      proof: method ? proof : undefined,
      auditorPrivateKey: envelopeKey(),
    });
    head = record.payloadHash;
    const urls = verifyUrls(JSON.stringify(record));
    const verb = status === "approved" ? (result === "recorded" ? "Recorded" : "Approved") : "Denied";
    const ran = forward ? "Forwarded." : "The tool was not run.";
    return {
      status,
      reason,
      message: `${verb}. ${input.tool}. ${ran} Record ${record.id}. Result ${record.result}. ${methodLine(record)}`,
      record,
      brief: briefFor(record),
      verifyUrl: urls.publicUrl,
      localUrl: urls.localUrl,
      forwardArgs: forward ? stripGatepass(input.args) : null,
      humanUrl: null,
      argsText: JSON.stringify(bound.bound),
    };
  }

  function approverFor(method: SignerMethod): { id: string; label: string; privateKey: Uint8Array } {
    if (method === "sample") {
      return { id: DEMO_APPROVER_ID, label: DEMO_APPROVER_LABEL, privateKey: demoPrivateKey("approver") };
    }
    if (!local) throw new Error("approver_key");
    if (method === "webauthn") return { id: "passkey", label: "Passkey", privateKey: local.privateKey };
    return { id: local.id, label: local.label, privateKey: local.privateKey };
  }

  function approverDirectoryKeys(): Record<string, string> {
    if (sample || !local) return demoApproverKeys();
    return { local_key: local.publicKey, passkey: local.publicKey };
  }

  function envelopeKey(): Uint8Array {
    if (sample || !local) return demoPrivateKey("auditor");
    return local.privateKey;
  }

  function permitFor(tool: string, now: string, policy: ReturnType<typeof parsePolicy>): Permit {
    const key = `${agentId}:${tool}:${now.slice(0, 10)}:${sample ? "sample" : "local"}`;
    const existing = permits.get(key);
    if (existing && Date.parse(now) < Date.parse(existing.expiresAt)) return existing;
    const permit = issuePermit(
      {
        id: nextId("pm"),
        firmId,
        agentId,
        taskClass: "tool_call",
        tools: [tool],
        issuedAt: shift(now, -60_000),
        expiresAt: shift(now, 24 * 60 * 60 * 1000),
        privateKey: sample || !local ? demoPrivateKey("firm") : local.privateKey,
      },
      policy,
    );
    permits.set(key, permit);
    return permit;
  }

  function hold(record: unknown, now: string): HoldResult {
    if (recordVerdict(record) !== "Valid") return holdNo("Hold only runs on a Valid record. This record was not changed.");
    if (!CLOCK.test(now)) return holdNo("The clock value is not UTC ISO-8601 with milliseconds. This record was not changed.");
    const prior = verifyDecisionRecord(record);
    if (!prior.ok || !prior.record) return holdNo("Hold only runs on a Valid record. This record was not changed.");
    const sampleRecord = prior.record.synthetic || prior.record.signer === "sample" || prior.record.publicKey === DEMO_AUDITOR_PUBLIC_KEY;
    const key = sampleRecord ? demoPrivateKey("auditor") : local?.privateKey;
    if (!key) return holdNo("Hold could not sign this record. This record was not changed.");
    const revoked = revokeDecisionRecord({ id: nextId("dr"), prior: prior.record, at: now, auditorPrivateKey: key });
    if (head === prior.record.payloadHash) head = revoked.payloadHash;
    const urls = verifyUrls(JSON.stringify(revoked));
    return {
      ok: true,
      message: `Held. ${revoked.id} revokes ${prior.record.id}. The earlier signature still checks. The authority does not stand.`,
      record: revoked,
      brief: briefFor(revoked),
      verifyUrl: urls.publicUrl,
      localUrl: urls.localUrl,
    };
  }

  function listOpen(): PendingView[] {
    return [...open.values()].filter((item) => item.state === "open").map(viewOf);
  }

  function pageUrl(): string | null {
    const origin = server?.origin() ?? null;
    return origin ? `${origin}/s/${sessionSecret}` : null;
  }

  function origins(): string[] {
    const origin = server?.origin();
    if (!origin) return [];
    const port = new URL(origin).port;
    return [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
  }

  return {
    risky,
    review,
    hold,
    noteTools,
    armDefaultDeny() {
      autoDeny = true;
    },
    sessionSecret() {
      return sessionSecret;
    },
    listPending(secret) {
      return secretOk(secret) ? listOpen() : null;
    },
    submit,
    enroll,
    passkeyIds(secret) {
      return secretOk(secret) ? passkeys.map((item) => item.credentialId) : null;
    },
    page() {
      const origin = server?.origin() ?? null;
      const url = pageUrl();
      return origin && url ? { origin, secret: sessionSecret, url } : null;
    },
    ready: server?.ready ?? Promise.resolve(),
    close() {
      server?.close();
    },
    keyPath() {
      return local?.file ?? null;
    },
  };
}

export function formatNote(parts: {
  message: string;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
}): string {
  const lines = [parts.message];
  if (parts.brief) lines.push(parts.brief.ops, parts.brief.engineer, parts.brief.approver);
  if (parts.verifyUrl) lines.push(`Verify: ${parts.verifyUrl}`);
  if (parts.localUrl) lines.push(`Local: ${parts.localUrl}`);
  return lines.join("\n");
}

/** Stderr form. Argument values and approval secrets are not written here. */
export function formatLog(parts: {
  message: string;
  brief: RoleBrief | null;
  verifyUrl: string | null;
  localUrl: string | null;
}): string {
  return formatNote(parts).replace(/sha256:[0-9a-f]{64}/g, "sha256:[redacted]");
}

function viewOf(pending: Pending): PendingView {
  return {
    id: pending.id,
    nonce: pending.nonce,
    tool: pending.tool,
    args: pending.bound,
    clean: pending.clean,
    actionHash: pending.hash,
    expiresAt: new Date(pending.expiresAt).toISOString(),
  };
}

function presenceFor(method: SignerMethod | null, result: string): DecisionRecordDoc["presence"] {
  if (method === "webauthn") return "webauthn_local";
  if (method === "ed25519") return "ed25519_local";
  if (method === "sample") return "software";
  return result === "recorded" ? "unspecified" : "unspecified";
}

function methodLine(record: DecisionRecordDoc): string {
  if (record.signer === "webauthn") return "Signed with a passkey.";
  if (record.signer === "ed25519") return "Signed with the key on this computer.";
  if (record.signer === "sample" || record.synthetic) return "Signed with the public sample key.";
  return "Signed with the key on this record.";
}

function plain(status: "denied", reason: string, message: string): ReviewResult {
  return {
    status,
    reason,
    message,
    record: null,
    brief: null,
    verifyUrl: null,
    localUrl: null,
    forwardArgs: null,
    humanUrl: null,
    argsText: null,
  };
}

function holdNo(message: string): HoldResult {
  return { ok: false, message, record: null, brief: null, verifyUrl: null, localUrl: null };
}

function stripGatepass(args: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (key.startsWith("gatepass")) continue;
    clean[key] = value;
  }
  return clean;
}

function bindArgs(tool: string, args: Record<string, unknown>): BoundArgs {
  for (const key of REF_KEYS) {
    const value = args[key];
    if (typeof value === "string" && CASE_REF.test(value)) {
      if (key === "caseRef") return { bound: args, caseRef: value };
      return { bound: { ...args, caseRef: value }, caseRef: value };
    }
  }
  const hex = digest(canonical({ tool, args })).slice(7, 15).toUpperCase();
  const caseRef = `GP-${hex}`;
  return { bound: { ...args, caseRef }, caseRef };
}

function shift(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

function openInBrowser(url: string): void {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "rundll32" : "xdg-open";
  const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", url] : [url];
  try {
    const child = spawnProcess(command, args, { stdio: "ignore", detached: true, shell: false });
    child.on("error", () => {});
    child.unref();
  } catch {
    return;
  }
}

function readPasskeys(file: string): StoredPasskey[] {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredPasskey);
  } catch {
    return [];
  }
}

function writePasskeys(file: string, keys: StoredPasskey[]): void {
  writeFileSync(file, JSON.stringify(keys), { mode: 0o600 });
  chmodSync(file, 0o600);
}

function isStoredPasskey(value: unknown): value is StoredPasskey {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.credentialId === "string" &&
    typeof item.publicKey === "string" &&
    (item.alg === "ES256" || item.alg === "Ed25519")
  );
}
