import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawn as spawnProcess } from "node:child_process";
import {
  actionHash,
  approvalStatement,
  base64urlDecode,
  canonical,
  DEMO_APPROVER_ID,
  DEMO_APPROVER_LABEL,
  DEMO_AUDITOR_PUBLIC_KEY,
  demoApproverKeys,
  demoPrivateKey,
  demoPublicKey,
  digest,
  evaluate,
  isWebAuthnProof,
  issueApproval,
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  mandateGap,
  mandateTermsHash,
  parsePolicy,
  publicKeyHex,
  revokeDecisionRecord,
  safeEqual,
  signCheckpoint,
  signMandate,
  signText,
  targetHash,
  toolDefinitionHash,
  verifyDecisionRecord,
  verifyMandate,
  verifyWebAuthnAssertion,
  webauthnChallenge,
  type ArgumentLimit,
  type BudgetGrant,
  type DecisionRecordDoc,
  type MandateTerms,
  type OutsideSigner,
  type Permit,
  type RecordSignature,
  type ResolvedTarget,
  type MandateGap,
  type SignedMandate,
  type WebAuthnProof,
} from "@gatepass/kit";
import { approverDirectory, loadApproverKey, type LocalApprover } from "./approver-key.js";
import { startApprovalServer, type ApprovalServer } from "./approval-server.js";
import { briefFor, recordVerdict, type RoleBrief } from "./brief.js";
import { parseAttestation } from "./cose.js";
import { verifyUrls } from "./link.js";
import { parseMajor, readAmount, type ParsedAmount } from "./amount.js";
import { defaultCallPolicy, loadCallPolicy, readCallPolicyFile, type BudgetRule, type CallPolicy } from "./call-policy.js";
import { classifyCall, factsFromTool, shouldHold, type CallKind, type ToolFacts } from "./classify.js";
import { classificationLine, type MoneyTool } from "./money.js";
import { challengeText, planCall, type LiveGrant } from "./plan.js";
import { spawnOutsideSigner } from "./outside-signer.js";
import { appendRecord, readRecordLog } from "./record-log.js";
import { resolveArgTargets, sameTargets } from "./targets.js";
import type { Witness } from "./witness.js";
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
  policyPath?: string;
  policyText?: string;
  approvers?: readonly NamedKey[];
  /** Signs decision records and checkpoints. The seed stays in that signer. */
  outsideSigner?: OutsideSigner;
  /** When set with a key file, the gate spawns a signer process and does not read the seed. */
  witnessKeyFile?: string;
  witness?: Witness;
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

export interface NamedKey {
  id: string;
  label: string;
  privateKey: Uint8Array;
}

export interface PendingView {
  id: string;
  nonce: string;
  tool: string;
  args: Record<string, unknown>;
  clean: Record<string, unknown>;
  actionHash: string;
  expiresAt: string;
  required: number;
  signed: number;
  budget: boolean;
  amount: string | null;
  currency: string | null;
  resolved: string[];
}

export interface PolicyStatus {
  ok: boolean;
  errors: string[];
  version: string | null;
}

export interface ProxyGate {
  risky(tool: string): boolean;
  review(input: ReviewInput): ReviewResult;
  hold(record: unknown, now: string): HoldResult;
  noteTools(tools: readonly { name: string; description?: unknown; inputSchema?: unknown; annotations?: unknown }[]): { line: string | null };
  armDefaultDeny(): void;
  policyStatus(): PolicyStatus;
  approvers(): { id: string; label: string }[];
  sessionSecret(): string;
  listPending(secret: string): PendingView[] | null;
  submit(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
  enroll(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
  previewMandate(secret: string, body: Record<string, unknown>): { ok: boolean; message: string; termsHash?: string; terms?: MandateTerms };
  passkeyIds(secret: string): string[] | null;
  page(): { origin: string; secret: string; url: string } | null;
  ready: Promise<void>;
  close(): void;
  keyPath(): string | null;
}

interface CallMeta {
  raw: Record<string, unknown>;
  rawHash: string;
  amount: ParsedAmount | null;
  required: number;
  signatures: RecordSignature[];
  budgetRef: string | null;
  budgetGrant: BudgetGrant | null;
  resolvedTargets: ResolvedTarget[];
  toolDefinitionHash: string | null;
  mandateRef: string | null;
}

interface Prepared {
  caseRef: string;
  bound: Record<string, unknown>;
  kind: CallKind;
  plan: ReturnType<typeof planCall>;
  policy: ReturnType<typeof parsePolicy>;
  permit: Permit;
  boundAction: ActionBody;
  meta: CallMeta;
}

interface StoredPasskey {
  credentialId: string;
  publicKey: string;
  alg: "ES256" | "Ed25519";
}

type SignerMethod = "sample" | "webauthn" | "ed25519";

interface Collected {
  approverId: string;
  approverLabel: string;
  publicKey: string;
  identity: string;
  method: SignerMethod;
  proof: WebAuthnProof | null;
  decidedAt: string;
  decision: "approve" | "deny";
  signature: string;
}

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
  required: number;
  budget: boolean;
  budgetRule: BudgetRule | null;
  amount: ParsedAmount | null;
  kind: CallKind;
  planReason: ReturnType<typeof planCall>["reason"];
  collected: Collected[];
  boundTargets: ResolvedTarget[];
  toolDefinitionHash: string | null;
  mandateRef: string | null;
  mandateDraft: MandateTerms | null;
}

interface LiveMandate {
  mandate: SignedMandate;
  used: number;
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
  const schemas = new Map<string, ToolFacts>();
  const toolDefs = new Map<string, string | null>();
  const outsideSigner = sample
    ? undefined
    : options.outsideSigner ?? (options.witnessKeyFile ? spawnOutsideSigner(options.witnessKeyFile) : undefined);
  const witness = sample ? undefined : options.witness;
  const permits = new Map<string, Permit>();
  const clock = options.clock ?? (() => new Date().toISOString());
  const sessionSecret = randomBytes(32).toString("hex");
  const passkeys: StoredPasskey[] = local ? readPasskeys(join(local.directory, "passkeys.json")) : [];
  const agentId = options.agentId ?? AGENT_ID;
  const firmId = options.firmId ?? FIRM_ID;
  const firmLabel = options.firmLabel ?? FIRM_LABEL;
  const loadedPolicy = options.policyText
    ? loadCallPolicy(options.policyText)
    : options.policyPath
      ? readCallPolicyFile(options.policyPath)
      : { ok: true as const, policy: defaultCallPolicy() };
  const callPolicy: CallPolicy | null = loadedPolicy.ok ? loadedPolicy.policy : null;
  const policyErrors = loadedPolicy.ok ? [] : loadedPolicy.errors;
  const ring = sample ? [] : approverRing(local, options.approvers);
  const logFile = !sample && local ? join(local.directory, "records.jsonl") : null;
  const stored = logFile ? readRecordLog(logFile) : null;
  const grants: LiveGrant[] = stored?.chainOk && callPolicy ? stored.grants.filter((grant) => grant.policyDigest === callPolicy.digest) : [];
  let head: string | null = stored?.head ?? null;
  let seq = stored?.seq ?? 1;
  const logId = loadLogId(local?.directory ?? null, sample, stored?.records.at(-1)?.logId);
  let chainSeq = nextChainSeq(stored?.records ?? []);
  let firstHash: string | null = stored?.records[0]?.payloadHash ?? null;
  let prevCheckpoint: string | null = null;
  try {
    prevCheckpoint = witness?.latest()?.checkpointHash ?? null;
  } catch {
    prevCheckpoint = null;
  }
  const mandates = loadMandates(local?.directory ?? null, stored?.records ?? []);
  let listFailed = false;
  let classifiedLine = "";
  if (stored) {
    for (const record of stored.records) {
      if (record.amount && (record.result === "recorded" || record.result === "would_have_sent")) used.add(record.actionHash);
    }
  }
  const server: ApprovalServer | null = options.listen === true
    ? startApprovalServer({
        list: (secret) => (secretOk(secret) ? { items: listOpen(), passkeyOnly, approvers: ring.map((key) => ({ id: key.id, label: key.label })) } : null),
        passkeyIds: (secret) => (secretOk(secret) ? passkeys.map((item) => item.credentialId) : null),
        submit: (secret, body) => submit(secret, body),
        enroll: (secret, body) => enroll(secret, body),
        preview: (secret, body) => previewMandate(secret, body),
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
    const facts = schemas.get(tool) ?? null;
    const classified = classifyCall({ tool, args: {}, facts, riskyNames: riskyTools });
    return shouldHold({
      kind: classified.kind,
      quiet: quietTools.has(tool),
      defaultDeny: (defaultDeny || listFailed) && !noDefaultDeny,
      destructiveHold: callPolicy ? callPolicy.destructiveHold : true,
    });
  }

  function noteTools(tools: readonly { name: string; description?: unknown; inputSchema?: unknown; annotations?: unknown }[]): { line: string | null } {
    const next = new Map<string, ToolFacts>();
    const found: MoneyTool[] = [];
    toolDefs.clear();
    for (const tool of tools) {
      if (!tool || typeof tool.name !== "string") continue;
      const facts = factsFromTool(tool);
      next.set(tool.name, facts);
      toolDefs.set(tool.name, toolDefinitionHash(tool));
      if ((facts.moneyFields.length > 0 || riskyTools.has(tool.name)) && !quietTools.has(tool.name)) {
        found.push({ name: tool.name, fields: facts.moneyFields.length > 0 ? facts.moneyFields : ["name"] });
      }
    }
    schemas.clear();
    for (const [name, facts] of next) schemas.set(name, facts);
    listFailed = false;
    const line = found.length > 0 ? classificationLine(found) : null;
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
    let prepared: Prepared;
    try {
      prepared = prepare(input);
    } catch {
      return plain("denied", "args_invalid", "These arguments cannot be signed. The tool was not run.");
    }
    const hashed = prepared.meta.rawHash;
    const consequential = prepared.kind === "money" || prepared.kind === "destructive" || prepared.kind === "unclassified";
    if (consequential && used.has(hashed)) {
      return plain("denied", "replay", "That approval was already used. The tool was not run.");
    }
    if (prepared.plan.hold) {
      const covered = matchingMandate(prepared, Date.parse(input.now));
      if (covered) {
        prepared.meta.mandateRef = covered.mandate.payloadHash;
        prepared.meta.required = 0;
        const version = callPolicy?.version ?? input.now.slice(0, 10);
        prepared.policy = parsePolicy(policyDocument(input.tool, false, version));
        const waiting = open.get(hashed);
        if (waiting) {
          waiting.state = "used";
          open.delete(hashed);
          byId.delete(waiting.id);
        }
        return signed(input, prepared, null, null, null, "recorded", "approved", "mandate", true);
      }
    }
    if (!prepared.plan.hold) {
      const reason = prepared.plan.reason === "budget" ? "budget" : "standing_policy";
      return signed(input, prepared, null, null, null, "recorded", "approved", reason, true);
    }
    const pending = open.get(hashed);
    const nowMs = Date.parse(input.now);
    if (pending && nowMs >= pending.expiresAt && pending.state !== "used") {
      open.delete(hashed);
      byId.delete(pending.id);
      return plain("denied", "expired", "That approval expired. Start again and approve within 5 minutes. The tool was not run.");
    }
    if (pending?.state === "approved") {
      const drift = driftReason(pending, prepared);
      if (drift) {
        const denied = signed(input, prepared, null, null, null, "denied", "denied", drift, false);
        return {
          ...denied,
          reason: drift,
          message: drift === "target_mismatch"
            ? `The resolved path changed after approval. ${input.tool} was not run. Record ${denied.record?.id ?? "none"}.`
            : `The tool definition changed after approval. ${input.tool} was not run. Record ${denied.record?.id ?? "none"}.`,
        };
      }
      if (pending.mandateRef) prepared.meta.mandateRef = pending.mandateRef;
      const approved = signed(input, prepared, pending, pending.method, pending.decidedAt, "would_have_sent", "approved", "approved", true);
      if (approved.status === "approved") {
        pending.state = "used";
        open.delete(hashed);
      }
      return approved;
    }
    if (pending?.state === "denied") {
      const denied = signed(input, prepared, pending, pending.method, pending.decidedAt, "denied", "denied", "denied", false);
      if (denied.record) {
        pending.state = "used";
        open.delete(hashed);
      }
      return denied;
    }
    if (pending?.state === "open") return challenge(input, prepared, pending);
    for (const other of open.values()) {
      if (other.state === "approved" && other.tool === input.tool && other.caseRef === prepared.caseRef && other.hash !== hashed) {
        const mismatch = signed(input, prepared, null, null, null, "denied", "denied", "args_mismatch", false);
        return {
          ...mismatch,
          reason: "args_mismatch",
          message: `The approval does not match these arguments. ${input.tool} was not run. Record ${mismatch.record?.id ?? "none"}.`,
        };
      }
    }
    const created = createPending(prepared, nowMs);
    return challenge(input, prepared, created);
  }

  function prepare(input: ReviewInput): Prepared {
    const raw = input.args;
    canonical(raw);
    const caseRef = caseRefFor(input.tool, raw);
    const bound = raw.caseRef === caseRef ? raw : { ...raw, caseRef };
    const facts = schemas.get(input.tool) ?? null;
    const classified = classifyCall({ tool: input.tool, args: raw, facts, riskyNames: riskyTools });
    const amountRead = readAmount(raw, classified.genericWrite);
    const plan = planCall({
      tool: input.tool,
      kind: classified.kind,
      quiet: quietTools.has(input.tool),
      defaultDeny: (defaultDeny || listFailed) && !noDefaultDeny,
      destructiveHold: callPolicy ? callPolicy.destructiveHold : true,
      policy: callPolicy,
      amount: amountRead.ok ? amountRead.amount : null,
      amountOk: amountRead.ok,
      nowMs: Date.parse(input.now),
      grants,
    });
    const version = callPolicy?.version ?? input.now.slice(0, 10);
    const document = policyDocument(input.tool, plan.hold, version);
    const policy = parsePolicy(document);
    const permit = permitFor(input.tool, input.now, policy);
    const base = {
      firmId,
      firmLabel,
      agentId,
      agentRole: "agent" as const,
      agentVersion: "v1.0",
      permitId: permit.id,
      tool: input.tool,
    };
    const boundAction: ActionBody = { ...base, args: bound };
    const rawHash = actionHash({ ...base, args: raw });
    return {
      caseRef,
      bound,
      kind: classified.kind,
      plan,
      policy,
      permit,
      boundAction,
      meta: {
        raw,
        rawHash,
        amount: amountRead.ok ? amountRead.amount : null,
        required: plan.required,
        signatures: [],
        budgetRef: plan.grant?.payloadHash ?? null,
        budgetGrant: null,
        resolvedTargets: resolveArgTargets(raw),
        toolDefinitionHash: toolDefs.get(input.tool) ?? null,
        mandateRef: null,
      },
    };
  }

  function createPending(prepared: Prepared, nowMs: number): Pending {
    const pending: Pending = {
      id: randomBytes(16).toString("hex"),
      nonce: randomBytes(16).toString("hex"),
      hash: prepared.meta.rawHash,
      tool: prepared.boundAction.tool,
      clean: prepared.meta.raw,
      bound: prepared.bound,
      caseRef: prepared.caseRef,
      expiresAt: nowMs + APPROVAL_WINDOW_MS,
      state: "open",
      method: null,
      proof: null,
      decidedAt: null,
      announced: false,
      required: prepared.plan.required,
      budget: false,
      budgetRule: prepared.plan.budgetRule,
      amount: prepared.meta.amount,
      kind: prepared.kind,
      planReason: prepared.plan.reason,
      collected: [],
      boundTargets: prepared.meta.resolvedTargets,
      toolDefinitionHash: prepared.meta.toolDefinitionHash,
      mandateRef: null,
      mandateDraft: null,
    };
    open.set(prepared.meta.rawHash, pending);
    byId.set(pending.id, pending);
    return pending;
  }

  function challenge(input: ReviewInput, prepared: Prepared, pending: Pending): ReviewResult {
    const link = pageUrl();
    if (link && options.openBrowser === true && !pending.announced) {
      pending.announced = true;
      openInBrowser(link);
    }
    return {
      status: "challenge",
      reason: "needs_human",
      message: `${challengeText(input.tool, { hold: true, required: pending.required, budgetRule: pending.budgetRule, grant: null, reason: pending.planReason }, pending.collected.length)}${mandateNote(prepared, Date.parse(input.now))}`,
      record: null,
      brief: null,
      verifyUrl: null,
      localUrl: null,
      forwardArgs: null,
      humanUrl: link,
      argsText: JSON.stringify(prepared.meta.raw),
    };
  }

  function submit(secret: string, body: Record<string, unknown>): { ok: boolean; message: string } {
    if (!secretOk(secret)) return { ok: false, message: "This approval link is not valid." };
    const id = body.id;
    const nonce = body.nonce;
    const decision = body.decision;
    if (typeof id !== "string" || typeof nonce !== "string") {
      return { ok: false, message: "This approval link is not valid." };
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
    if (decision !== "approve" && decision !== "approve_budget" && decision !== "deny" && decision !== "approve_mandate") {
      return { ok: false, message: "Choose approve or deny." };
    }
    if (decision === "approve_mandate") return signPendingMandate(pending, body, now);
    if (typeof body.argsDigest === "string" && body.argsDigest !== digest(canonical(pending.clean))) {
      return { ok: false, message: "These are not the arguments on the page. The tool was not run." };
    }
    if (decision === "approve_budget" && !pending.budgetRule) {
      return { ok: false, message: "This call is not covered by a budget." };
    }
    const chosen = decision === "deny" ? "deny" : "approve";
    const method = chosen === "deny" ? (sample ? "sample" : "ed25519") : body.method;
    if (method !== "webauthn" && method !== "ed25519" && method !== "sample") {
      return { ok: false, message: "Choose how to sign this approval." };
    }
    if (passkeyOnly && method === "ed25519" && chosen === "approve") {
      return { ok: false, message: "This computer accepts a passkey only. The key file cannot approve." };
    }
    if (chosen === "approve" && !methodAllowed(method)) return { ok: false, message: "This approval cannot be signed that way." };
    let proof: WebAuthnProof | null = null;
    if (method === "webauthn") {
      const checked = proofFromAssertion(body.assertion, pending.hash);
      if (!checked.ok) return { ok: false, message: checked.message };
      proof = checked.proof;
    }
    const key = signingKey(method, typeof body.approverId === "string" ? body.approverId : undefined);
    if (!key) return { ok: false, message: "That approval key is not on this computer." };
    const approverId = method === "webauthn" && proof ? passkeyApproverId(proof.credentialId) : key.id;
    const identity = method === "webauthn" && proof ? `webauthn:${proof.publicKey}` : `ed25519:${key.publicKey}`;
    if (pending.collected.some((item) => item.identity === identity || item.approverId === approverId)) {
      return { ok: false, message: "This key already approved. A different key must sign." };
    }
    const signature = signText(
      approvalStatement({ actionHash: pending.hash, approverId, decision: chosen, decidedAt: now }),
      key.privateKey,
    );
    pending.collected.push({
      approverId,
      approverLabel: method === "webauthn" ? "Passkey" : key.label,
      publicKey: key.publicKey,
      identity,
      method,
      proof,
      decidedAt: now,
      decision: chosen,
      signature,
    });
    pending.method = method;
    pending.proof = proof;
    pending.decidedAt = now;
    if (chosen === "deny") {
      pending.state = "denied";
      pending.required = 1;
      return { ok: true, message: "Denied. The tool will not run." };
    }
    if (decision === "approve_budget") pending.budget = true;
    if (pending.collected.length < pending.required) {
      return { ok: true, message: `${pending.collected.length} of ${pending.required} approvals are recorded. A different key must approve.` };
    }
    pending.state = "approved";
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
    prepared: Prepared,
    pending: Pending | null,
    method: SignerMethod | null,
    decidedAt: string | null,
    result: "recorded" | "would_have_sent" | "denied" | "escalated",
    status: "approved" | "denied",
    reason: string,
    forward: boolean,
  ): ReviewResult {
    const collected = pending?.collected ?? [];
    const first = collected[0] ?? null;
    let approval: ReturnType<typeof issueApproval> | null = null;
    if (first && decidedAt) {
      const approver = approverFor(first);
      approval = issueApproval({
        id: nextId("ap"),
        action: prepared.boundAction,
        permit: prepared.permit,
        approverId: approver.id,
        approverLabel: approver.label,
        decision: result === "denied" ? "deny" : "approve",
        decidedAt,
        approvalWindowSeconds: prepared.policy.approvalWindowSeconds,
        privateKey: approver.privateKey,
      });
      const decided = evaluate({
        now: input.now,
        policy: prepared.policy,
        permit: prepared.permit,
        action: prepared.boundAction,
        approval,
        approverKeys: approverDirectoryKeys(collected),
      });
      if (result !== "denied" && decided.outcome !== "allow") {
        return plain("denied", decided.reason, `The approval was not accepted. ${input.tool} was not run.`);
      }
    }
    const receipt = issueReceipt({
      id: nextId("rc"),
      policy: prepared.policy,
      action: prepared.boundAction,
      permit: prepared.permit,
      approval,
      approverKeys: approverDirectoryKeys(collected),
      now: input.now,
      result,
      prevHash: null,
      synthetic: sample,
      caseRef: prepared.caseRef,
      auditorPrivateKey: envelopeKey(),
    });
    const signatures = result === "recorded" ? [] : toSignatures(collected);
    const approvalsRequired = result === "recorded" ? 0 : signatures.length === 0 ? 0 : Math.max(pending?.required ?? 1, 1);
    let budgetRef = result === "recorded" ? prepared.meta.budgetRef : null;
    let budgetGrant: BudgetGrant | null = null;
    if (pending?.budget && pending.budgetRule && callPolicy && result === "would_have_sent" && decidedAt) {
      budgetGrant = {
        id: pending.budgetRule.id,
        currency: pending.budgetRule.currency,
        tools: [...pending.budgetRule.tools],
        windowStart: decidedAt,
        windowEnd: new Date(Date.parse(decidedAt) + pending.budgetRule.windowSeconds * 1000).toISOString(),
        maxCount: pending.budgetRule.maxCount,
        maxSum: pending.budgetRule.maxSum,
        policyDigest: callPolicy.digest,
      };
      budgetRef = null;
    }
    const presence = presenceFor(method, result);
    const record = issueDecisionRecord({
      id: nextId("dr"),
      receipt,
      namespaceId: NAMESPACE_ID,
      profileId: PROFILE_ID,
      playbookId: PLAYBOOK_ID,
      playbookVersion: input.now.slice(0, 10),
      policyId: POLICY_ID,
      policyVersion: callPolicy?.version ?? input.now.slice(0, 10),
      prevHash: head,
      presence,
      signer: first ? first.method : undefined,
      proof: first ? first.proof : undefined,
      binding: {
        rawArgsHash: digest(canonical(prepared.meta.raw)),
        actionHash: prepared.meta.rawHash,
        budgetRef,
        amount: prepared.meta.amount?.major ?? null,
        currency: prepared.meta.amount?.currency ?? null,
        approvalsRequired,
        signatures,
        budgetGrant,
        integrity: {
          toolDefinitionHash: prepared.meta.toolDefinitionHash,
          resolvedTargets: prepared.meta.resolvedTargets,
          targetHash: targetHash(prepared.meta.resolvedTargets),
          mandateRef: prepared.meta.mandateRef,
          seq: chainSeq,
          logId,
        },
      },
      auditorPrivateKey: envelopeKey(),
      outsideSigner,
    });
    if (witness) {
      try {
        publishCheckpoint(record);
      } catch {
        return plain("denied", "witness", "The witness did not accept the chain head. The tool was not run.");
      }
    }
    if (logFile) {
      try {
        appendRecord(logFile, record);
      } catch {
        return plain("denied", "record_store", "The decision record could not be stored. The tool was not run.");
      }
    }
    head = record.payloadHash;
    firstHash ??= record.payloadHash;
    chainSeq += 1;
    if (forward && prepared.kind !== "read" && prepared.kind !== "standing") used.add(prepared.meta.rawHash);
    if (forward && prepared.meta.mandateRef) noteMandateUse(prepared.meta.mandateRef);
    if (budgetGrant) rememberGrant(record);
    else if (forward && budgetRef && prepared.meta.amount) spend(budgetRef, prepared.meta.amount);
    const urls = verifyUrls(JSON.stringify(record));
    const verb = reason === "mandate"
      ? "Covered by a signed mandate"
      : budgetRef
        ? "Covered by an approved budget"
        : status === "approved"
        ? result === "recorded"
          ? "Recorded"
          : "Approved"
        : "Denied";
    const ran = forward ? "Forwarded." : "The tool was not run.";
    const budgetNote = budgetRef ? ` Budget record ${grants.find((grant) => grant.payloadHash === budgetRef)?.recordId ?? budgetRef}.` : "";
    return {
      status,
      reason,
      message: `${verb}. ${input.tool}. ${ran} Record ${record.id}. Result ${record.result}.${budgetNote} ${methodLine(record)}`,
      record,
      brief: briefFor(record),
      verifyUrl: urls.publicUrl,
      localUrl: urls.localUrl,
      forwardArgs: forward ? stripGatepass(input.args) : null,
      humanUrl: null,
      argsText: JSON.stringify(prepared.meta.raw),
    };
  }

  function approverFor(collected: Collected): { id: string; label: string; privateKey: Uint8Array } {
    if (collected.method === "sample") {
      return { id: DEMO_APPROVER_ID, label: DEMO_APPROVER_LABEL, privateKey: demoPrivateKey("approver") };
    }
    const key = ring.find((item) => publicKeyHex(item.privateKey) === collected.publicKey);
    if (!key) throw new Error("approver_key");
    return { id: collected.approverId, label: collected.approverLabel, privateKey: key.privateKey };
  }

  function signingKey(method: SignerMethod, approverId?: string): { id: string; label: string; privateKey: Uint8Array; publicKey: string } | null {
    if (method === "sample") {
      return { id: DEMO_APPROVER_ID, label: DEMO_APPROVER_LABEL, privateKey: demoPrivateKey("approver"), publicKey: demoPublicKey("approver") };
    }
    if (method === "webauthn") {
      if (!local) return null;
      return { id: local.id, label: local.label, privateKey: local.privateKey, publicKey: local.publicKey };
    }
    const wanted = approverId ?? local?.id;
    if (!wanted) return null;
    const found = ring.find((item) => item.id === wanted);
    if (!found) return null;
    return { id: found.id, label: found.label, privateKey: found.privateKey, publicKey: publicKeyHex(found.privateKey) };
  }

  function rememberGrant(record: DecisionRecordDoc): void {
    const grant = record.budgetGrant;
    if (!grant) return;
    const maxMinor = parseMajor(grant.maxSum);
    const spent = record.amount ? parseMajor(record.amount) : 0n;
    if (maxMinor === null || spent === null) return;
    grants.push({
      payloadHash: record.payloadHash,
      recordId: record.id,
      policyDigest: grant.policyDigest,
      currency: grant.currency,
      tools: [...grant.tools],
      windowStart: grant.windowStart,
      windowEnd: grant.windowEnd,
      maxCount: grant.maxCount,
      maxSum: grant.maxSum,
      maxMinor,
      spentCount: 1,
      spentMinor: spent,
      revoked: false,
    });
  }

  function spend(payloadHash: string, amount: ParsedAmount): void {
    const grant = grants.find((item) => item.payloadHash === payloadHash);
    if (!grant) return;
    grant.spentCount += 1;
    grant.spentMinor += amount.minor;
  }

  function approverDirectoryKeys(collected: readonly Collected[] = []): Record<string, string> {
    if (sample) return demoApproverKeys();
    const keys: Record<string, string> = {};
    for (const key of ring) keys[key.id] = publicKeyHex(key.privateKey);
    for (const item of collected) keys[item.approverId] = item.publicKey;
    return keys;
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
    if (!key && !outsideSigner) return holdNo("Hold could not sign this record. This record was not changed.");
    const revoked = revokeDecisionRecord({
      id: nextId("dr"),
      prior: prior.record,
      at: now,
      auditorPrivateKey: key ?? demoPrivateKey("auditor"),
      outsideSigner: sampleRecord ? undefined : outsideSigner,
      nextSeq: prior.record.v === 3 ? chainSeq : undefined,
    });
    if (witness && !sampleRecord) {
      try {
        publishCheckpoint(revoked);
      } catch {
        return holdNo("The witness did not accept the chain head. This record was not changed.");
      }
    }
    if (logFile) {
      try {
        appendRecord(logFile, revoked);
      } catch {
        return holdNo("Hold could not store the record. This record was not changed.");
      }
    }
    if (head === prior.record.payloadHash) head = revoked.payloadHash;
    if (revoked.v === 3 && revoked.seq) chainSeq = revoked.seq + 1;
    firstHash ??= revoked.payloadHash;
    const live = grants.find((grant) => grant.payloadHash === prior.record?.payloadHash);
    if (live) live.revoked = true;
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

  function publishCheckpoint(record: DecisionRecordDoc): void {
    if (!witness || !outsideSigner || !record.seq) throw new Error("witness");
    const checkpoint = signCheckpoint({
      v: 1,
      kind: "gatepass.checkpoint",
      logId,
      seq: record.seq,
      head: record.payloadHash,
      first: firstHash ?? record.payloadHash,
      prevCheckpoint,
      at: record.at,
    }, outsideSigner);
    witness.publish(checkpoint);
    prevCheckpoint = checkpoint.payloadHash;
  }

  function previewMandate(secret: string, body: Record<string, unknown>): { ok: boolean; message: string; termsHash?: string; terms?: MandateTerms } {
    if (!secretOk(secret)) return { ok: false, message: "This approval link is not valid." };
    const pending = typeof body.id === "string" ? byId.get(body.id) : undefined;
    if (!pending || pending.state !== "open" || typeof body.nonce !== "string" || !safeEqual(body.nonce, pending.nonce)) {
      return { ok: false, message: "That call is no longer waiting." };
    }
    const now = clock();
    if (!CLOCK.test(now) || Date.parse(now) >= pending.expiresAt) {
      return { ok: false, message: "That approval expired. Start again and approve within 5 minutes." };
    }
    const method = body.method === "webauthn" ? "webauthn" : "ed25519";
    const terms = pending.mandateDraft ?? buildTerms(pending, body, now, method);
    if (!terms) return { ok: false, message: "This mandate could not be read." };
    pending.mandateDraft = terms;
    return { ok: true, message: "Sign this mandate. Calls inside it run, and each one gets its own record.", termsHash: mandateTermsHash(terms), terms };
  }

  function signPendingMandate(pending: Pending, body: Record<string, unknown>, now: string): { ok: boolean; message: string } {
    if (sample) return { ok: false, message: "This Sample record does not open a mandate." };
    const method = body.method;
    if (method !== "webauthn" && method !== "ed25519") return { ok: false, message: "Choose how to sign this mandate." };
    if (passkeyOnly && method !== "webauthn") return { ok: false, message: "This computer accepts a passkey only. The key file cannot approve." };
    if (!methodAllowed(method)) return { ok: false, message: "This mandate cannot be signed that way." };
    const terms = pending.mandateDraft ?? buildTerms(pending, body, now, method);
    if (!terms) return { ok: false, message: "This mandate could not be read." };
    const termsHash = mandateTermsHash(terms);
    let proof: WebAuthnProof | null = null;
    if (method === "webauthn") {
      const checked = proofFromAssertion(body.assertion, termsHash);
      if (!checked.ok) return { ok: false, message: checked.message };
      proof = checked.proof;
    }
    const key = signingKey(method, typeof body.approverId === "string" ? body.approverId : undefined);
    if (!key) return { ok: false, message: "That approval key is not on this computer." };
    const approverId = method === "webauthn" ? "passkey" : key.id;
    if (terms.approverId !== approverId) return { ok: false, message: "This mandate was prepared for a different key." };
    if (mandateGap(terms, snapshot(pending.tool, pending.clean, pending.amount, pending.boundTargets, pending.toolDefinitionHash, Date.parse(now), 0))) {
      return { ok: false, message: "This mandate does not cover the call that is waiting." };
    }
    let mandate: SignedMandate;
    try {
      mandate = signMandate(terms, { signer: method, proof, publicKey: key.publicKey, privateKey: key.privateKey });
    } catch {
      return { ok: false, message: "The passkey signature does not match this mandate." };
    }
    const signature = signText(approvalStatement({ actionHash: pending.hash, approverId, decision: "approve", decidedAt: now }), key.privateKey);
    pending.collected = [{
      approverId,
      approverLabel: method === "webauthn" ? "Passkey" : key.label,
      publicKey: key.publicKey,
      identity: method === "webauthn" && proof ? `webauthn:${proof.publicKey}` : `ed25519:${key.publicKey}`,
      method,
      proof,
      decidedAt: now,
      decision: "approve",
      signature,
    }];
    pending.method = method;
    pending.proof = proof;
    pending.decidedAt = now;
    pending.mandateRef = mandate.payloadHash;
    pending.mandateDraft = terms;
    pending.required = 1;
    pending.state = "approved";
    rememberMandate(mandate);
    return { ok: true, message: "Mandate signed. Calls inside it run, and each one gets its own record. Call the tool again with the same arguments." };
  }

  function matchingMandate(prepared: Prepared, nowMs: number): LiveMandate | null {
    for (const live of mandates) {
      const gap = mandateGap(live.mandate, snapshot(prepared.boundAction.tool, prepared.meta.raw, prepared.meta.amount, prepared.meta.resolvedTargets, prepared.meta.toolDefinitionHash, nowMs, live.used));
      if (!gap) return live;
    }
    return null;
  }

  function mandateNote(prepared: Prepared, nowMs: number): string {
    const live = mandates[0];
    if (!live) return "";
    const gap = mandateGap(live.mandate, snapshot(prepared.boundAction.tool, prepared.meta.raw, prepared.meta.amount, prepared.meta.resolvedTargets, prepared.meta.toolDefinitionHash, nowMs, live.used));
    return gap ? ` ${gapLine(gap)}` : "";
  }

  function buildTerms(pending: Pending, body: Record<string, unknown>, now: string, method: "webauthn" | "ed25519"): MandateTerms | null {
    const tools = readTools(body.tools, pending.tool);
    const maxCount = readCount(body.maxCount);
    const expiresAt = readExpiry(body.expiresAt, now);
    const cap = readCap(body, pending.amount);
    const limits = readLimits(body.argumentLimits);
    const prefixes = readPrefixes(body.pathPrefixes, pending.boundTargets);
    if (!tools || maxCount === null || !expiresAt || !cap || !limits || !prefixes) return null;
    const approverId = method === "webauthn"
      ? "passkey"
      : typeof body.approverId === "string" && /^[a-z0-9_-]{3,64}$/.test(body.approverId)
        ? body.approverId
        : local?.id ?? "local_key";
    const approverLabel = method === "webauthn" ? "Passkey" : ring.find((key) => key.id === approverId)?.label ?? "Local key";
    const pins = tools.flatMap((tool) => {
      const hash = toolDefs.get(tool);
      return hash ? [{ tool, hash }] : [];
    });
    return {
      v: 1,
      kind: "gatepass.mandate",
      id: `md_${digest(canonical({ hash: pending.hash, tools, maxCount, expiresAt, cap, limits, prefixes })).slice(7, 23)}`,
      tools,
      currency: cap.currency,
      maxAmount: cap.amount,
      maxCount,
      expiresAt,
      argumentLimits: limits,
      pathPrefixes: prefixes,
      toolDefinitionHashes: pins,
      approverId,
      approverLabel,
    };
  }

  function driftReason(pending: Pending, prepared: Prepared): "target_mismatch" | "tool_definition" | null {
    if (!sameTargets(pending.boundTargets, prepared.meta.resolvedTargets)) return "target_mismatch";
    if (pending.toolDefinitionHash && pending.toolDefinitionHash !== prepared.meta.toolDefinitionHash) return "tool_definition";
    return null;
  }

  function rememberMandate(mandate: SignedMandate): void {
    mandates.push({ mandate, used: 0 });
    if (!local) return;
    const file = join(local.directory, "mandates.jsonl");
    appendFileSync(file, `${JSON.stringify(mandate)}\n`, { mode: 0o600 });
    chmodSync(file, 0o600);
  }

  function noteMandateUse(payloadHash: string): void {
    const live = mandates.find((item) => item.mandate.payloadHash === payloadHash);
    if (live) live.used += 1;
  }

  return {
    risky,
    review,
    hold,
    noteTools,
    armDefaultDeny() {
      listFailed = true;
    },
    policyStatus() {
      const chain = stored && !stored.chainOk ? ["The record log is not a single chain. Budgets are off."] : [];
      return { ok: callPolicy !== null, errors: [...policyErrors, ...chain], version: callPolicy?.version ?? null };
    },
    approvers() {
      return ring.map((key) => ({ id: key.id, label: key.label }));
    },
    sessionSecret() {
      return sessionSecret;
    },
    listPending(secret) {
      return secretOk(secret) ? listOpen() : null;
    },
    submit,
    enroll,
    previewMandate,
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

function snapshot(
  tool: string,
  args: Record<string, unknown>,
  amount: ParsedAmount | null,
  resolvedTargets: readonly ResolvedTarget[],
  toolDefinitionHash: string | null,
  nowMs: number,
  usedCount: number,
) {
  return {
    tool,
    args,
    amount: amount?.major ?? null,
    currency: amount?.currency ?? null,
    resolvedTargets,
    toolDefinitionHash,
    nowMs,
    usedCount,
  };
}

function gapLine(gap: MandateGap): string {
  if (gap === "expired") return "The mandate has expired.";
  if (gap === "tool") return "This tool is outside the signed mandate.";
  if (gap === "definition") return "The tool definition changed after the mandate was signed.";
  if (gap === "path") return "The resolved path is outside the mandate.";
  if (gap === "argument") return "An argument is outside the mandate.";
  if (gap === "currency") return "This currency is outside the mandate.";
  if (gap === "amount") return "This amount is above the mandate cap.";
  return "The mandate has no uses left.";
}

function readTools(value: unknown, current: string): string[] | null {
  if (value === undefined) return [current];
  if (!Array.isArray(value) || value.length === 0 || value.length > 32) return null;
  if (value.some((item) => typeof item !== "string" || !/^[a-z0-9_]{2,64}$/.test(item))) return null;
  const tools = [...new Set(value as string[])].sort();
  return tools.includes(current) ? tools : null;
}

function readCount(value: unknown): number | null {
  if (value === undefined) return 5;
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 10_000 ? value : null;
}

function readExpiry(value: unknown, now: string): string | null {
  const start = Date.parse(now);
  if (value === undefined) return new Date(start + 15 * 60 * 1000).toISOString();
  if (typeof value !== "string" || !CLOCK.test(value)) return null;
  const end = Date.parse(value);
  if (!Number.isFinite(end) || end <= start || end > start + 24 * 60 * 60 * 1000) return null;
  return value;
}

function readCap(body: Record<string, unknown>, amount: ParsedAmount | null): { amount: string | null; currency: string | null } | null {
  if (body.maxAmount === undefined && body.currency === undefined) {
    return amount ? { amount: amount.major, currency: amount.currency } : { amount: null, currency: null };
  }
  if (typeof body.maxAmount !== "string" || !/^\d{1,12}\.\d{2}$/.test(body.maxAmount)) return null;
  if (typeof body.currency !== "string" || !/^[A-Z]{3}$/.test(body.currency)) return null;
  return { amount: body.maxAmount, currency: body.currency };
}

function readLimits(value: unknown): ArgumentLimit[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 32) return null;
  const limits: ArgumentLimit[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const limit = item as Record<string, unknown>;
    if (typeof limit.key !== "string" || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(limit.key)) return null;
    if (limit.op !== "eq" && limit.op !== "max" && limit.op !== "prefix") return null;
    if (typeof limit.value !== "string" || limit.value.length < 1 || limit.value.length > 256) return null;
    limits.push({ key: limit.key, op: limit.op, value: limit.value });
  }
  return limits;
}

function readPrefixes(value: unknown, targets: readonly ResolvedTarget[]): string[] | null {
  if (value === undefined) {
    return [...new Set(targets.map((target) => dirname(target.resolved)).filter((prefix) => prefix.length > 1 && prefix !== "/"))].sort();
  }
  if (!Array.isArray(value) || value.length > 32) return null;
  if (value.some((item) => typeof item !== "string" || item.length < 1 || item.length > 4096 || item.includes("\0"))) return null;
  return [...new Set(value as string[])].sort();
}

function loadLogId(directory: string | null, sample: boolean, previous: string | undefined): string {
  if (previous && /^[A-Za-z0-9_-]{4,80}$/.test(previous)) return previous;
  if (sample || !directory) return "log_sample";
  const file = join(directory, "log-id.txt");
  try {
    const text = readFileSync(file, "utf8").trim();
    if (/^[A-Za-z0-9_-]{4,80}$/.test(text)) return text;
  } catch {
    /* a new log */
  }
  const id = `log_${randomBytes(8).toString("hex")}`;
  writeFileSync(file, id, { mode: 0o600 });
  chmodSync(file, 0o600);
  return id;
}

function nextChainSeq(records: readonly DecisionRecordDoc[]): number {
  let max = 0;
  for (const record of records) if (typeof record.seq === "number" && record.seq > max) max = record.seq;
  return max + 1;
}

function loadMandates(directory: string | null, records: readonly DecisionRecordDoc[]): LiveMandate[] {
  if (!directory) return [];
  const file = join(directory, "mandates.jsonl");
  if (!existsSync(file)) return [];
  const mandates: LiveMandate[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (line.trim().length === 0) continue;
    try {
      const checked = verifyMandate(JSON.parse(line) as unknown);
      if (checked.ok) mandates.push({ mandate: checked.mandate, used: 0 });
    } catch {
      continue;
    }
  }
  for (const record of records) {
    if (!record.mandateRef || record.revokeStatus === "revoked" || record.result === "denied" || record.result === "revoked") continue;
    const live = mandates.find((item) => item.mandate.payloadHash === record.mandateRef);
    if (live) live.used += 1;
  }
  return mandates;
}

function viewOf(pending: Pending): PendingView {
  return {
    id: pending.id,
    nonce: pending.nonce,
    tool: pending.tool,
    args: pending.clean,
    clean: pending.clean,
    actionHash: pending.hash,
    expiresAt: new Date(pending.expiresAt).toISOString(),
    required: pending.required,
    signed: pending.collected.length,
    budget: pending.budgetRule !== null && pending.required <= 1,
    amount: pending.amount?.major ?? null,
    currency: pending.amount?.currency ?? null,
    resolved: pending.boundTargets.map((target) => target.resolved),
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

function caseRefFor(tool: string, args: Record<string, unknown>): string {
  for (const key of REF_KEYS) {
    const value = args[key];
    if (typeof value === "string" && CASE_REF.test(value)) return value;
  }
  const hex = digest(canonical({ tool, args })).slice(7, 15).toUpperCase();
  return `GP-${hex}`;
}

function toSignatures(collected: readonly Collected[]): RecordSignature[] {
  return collected.map((item) => ({
    approverId: item.approverId,
    approverLabel: item.approverLabel,
    decidedAt: item.decidedAt,
    decision: item.decision,
    signer: item.method,
    alg: "ed25519" as const,
    publicKey: item.publicKey,
    signature: item.signature,
    proof: item.proof,
  }));
}

function passkeyApproverId(credentialId: string): string {
  return `pk_${digest(credentialId).slice(7, 23)}`;
}

function approverRing(local: LocalApprover | null, extra: readonly NamedKey[] | undefined): NamedKey[] {
  const ring: NamedKey[] = [];
  if (local) ring.push({ id: local.id, label: local.label, privateKey: local.privateKey });
  for (const key of extra ?? []) ring.push(key);
  if (local) ring.push(...loadExtraKeys(local.directory));
  return ring;
}

function loadExtraKeys(directory: string): NamedKey[] {
  const folder = join(directory, "approvers");
  let names: string[] = [];
  try {
    names = readdirSync(folder);
  } catch {
    return [];
  }
  const keys: NamedKey[] = [];
  for (const name of names) {
    if (!/^[a-z0-9_-]{3,64}\.key$/.test(name)) continue;
    const id = name.slice(0, -4);
    const bytes = new Uint8Array(readFileSync(join(folder, name)));
    if (bytes.length !== 32) continue;
    const label = id.replaceAll("_", " ").replace(/^./, (char) => char.toUpperCase());
    keys.push({ id, label: label.length >= 2 ? label : "Second key", privateKey: bytes });
  }
  return keys;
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
