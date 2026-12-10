import { canonical, demoPrivateKey, demoPublicKey, verifyDecisionRecord, type DecisionRecordDoc } from "@gatepass/kit";
import { verifyOutcomeEntry, type OutcomeEntry } from "@gatepass/mcp-gatepass/sep2848";
import { cborDecode, encodeBstr, encodeInt, encodeMap, encodeTag, encodeTstr, isTag, sigStructure1 } from "./cbor.js";
import { b64, publicFromSeed, signBytes } from "./ed25519.js";
import { jcsPlain, sha256 } from "./jcs.js";
import { DECISION_TYPE, OUTCOME_TYPE, verifyDecision, verifyOutcome, type Binding, type TrustPolicy } from "./verify.js";

const STATEMENT = "https://in-toto.io/Statement/v1";
const PAYLOAD_TYPE = "application/vnd.in-toto+json";
export const DECISION_MAKER = "gatepass:auditor";
export const OUTCOME_SIGNER = "gatepass:firm";

const AUDITOR_KEY = demoPrivateKey("auditor");
const FIRM_KEY = demoPrivateKey("firm");
const AUDITOR_PUB = publicFromSeed(AUDITOR_KEY);
const FIRM_PUB = publicFromSeed(FIRM_KEY);
const AUDITOR_B64 = b64(AUDITOR_PUB);
const FIRM_B64 = b64(FIRM_PUB);

export interface BuiltReceipt {
  binding: Binding;
  bytes: Uint8Array;
  contentRoot: string;
  parametersDigest: string;
  decidedAt: string;
  expiresAt: string;
  decisionMakerId: string;
  agentId: string;
  approvalBytes?: Uint8Array;
}

export function receiptKind(bytes: Uint8Array, binding: Binding): "decision" | "outcome" | null {
  try {
    const payload = binding === "cose" ? cosePayload(bytes) : payloadOf(bytes, "dsse");
    if (!isRecord(payload)) return null;
    const type = payload.predicateType ?? payload.type;
    if (type === DECISION_TYPE) return "decision";
    if (type === OUTCOME_TYPE) return "outcome";
    return null;
  } catch {
    return null;
  }
}

export function embeddedRecordTime(bytes: Uint8Array, binding: Binding): string | null {
  try {
    const embedded = embeddedDecision(bytes, binding);
    if (!embedded || !isRecord(embedded.record) || typeof embedded.record.at !== "string") return null;
    return embedded.record.at;
  } catch {
    return null;
  }
}

export function samplePolicy(agentId: string): TrustPolicy {
  return {
    decision: { [AUDITOR_B64]: [DECISION_MAKER] },
    outcome: { [FIRM_B64]: [agentId] },
  };
}

export function exportDecision(record: unknown, args: Record<string, unknown>, binding: Binding, expiresAt?: string): BuiltReceipt {
  const check = verifyDecisionRecord(record, { args });
  if (!check.ok || !check.record) throw new Error(check.errors.join(",") || "decision_not_verifiable");
  const doc = check.record;
  if (doc.publicKey !== demoPublicKey("auditor")) throw new Error("sample_key_required");
  const actionBytes = Buffer.from(actionCanonical(doc, args), "utf8");
  const parametersDigest = sha256(actionBytes);
  if (`sha256:${parametersDigest}` !== doc.actionHash) throw new Error("action_bytes_mismatch");
  const decisionBytes = Buffer.from(canonical(doc), "utf8");
  const decisionDigest = sha256(decisionBytes);
  const policyBytes = Buffer.from(
    jcsPlain({ playbookId: doc.playbookId, playbookVersion: doc.playbookVersion, policyId: doc.policyId, policyVersion: doc.policyVersion }),
    "utf8",
  );
  const window = expiresAt ?? plusHours(doc.at, 24);
  const allow = doc.result === "recorded" || doc.result === "would_have_sent" || doc.result === "would_have_closed" || doc.result === "executed";
  const verdict = allow ? "ALLOW" : doc.result === "escalated" ? "ESCALATE" : "DENY";
  const approval = allow && doc.approverId ? approvalRecord(doc, parametersDigest, window) : null;
  const reasonCodes = approval ? ["user_approval"] : verdict === "ALLOW" ? ["standing_policy"] : doc.result === "revoked" ? ["authority_withdrawn"] : doc.result === "escalated" ? ["escalated"] : ["denied"];
  const inputSnapshot: Array<Record<string, unknown>> = [
    { digest: { sha256: parametersDigest }, mediaType: "application/json", name: "action bytes" },
    { digest: { sha256: decisionDigest }, mediaType: "application/json", name: "gatepass.decision" },
  ];
  if (approval) {
    inputSnapshot.push({ digest: { sha256: sha256(approval) }, mediaType: "application/json", name: "approval record" });
  }
  const trace: Record<string, unknown> = {
    gatepassAction: actionBytes.toString("utf8"),
    gatepassDecision: decisionBytes.toString("utf8"),
    traceId: doc.id,
  };
  if (doc.prevHash) trace.parentId = doc.prevHash;
  if (approval) trace.gatepassApproval = Buffer.from(approval).toString("utf8");
  const predicate: Record<string, unknown> = {
    schemaVersion: "0.1.0",
    decisionId: doc.id,
    decisionType: "preActionAuthorization",
    decidedAt: doc.at,
    recordedAt: doc.at,
    decisionMaker: { id: DECISION_MAKER },
    agent: { id: doc.agentId },
    principal: { id: doc.approverId ?? doc.firmId },
    proposedAction: {
      actionType: doc.tool,
      method: doc.result,
      parametersDigest: { sha256: parametersDigest },
      target: { name: doc.caseRef },
    },
    inputSnapshot,
    policyBoundary: {
      policyEngine: "gatepass",
      policyId: doc.policyId,
      decisionPath: `${doc.playbookId}/${doc.result}`,
      policyDigest: { sha256: sha256(policyBytes) },
      bundleRevision: doc.policyVersion,
    },
    evidenceRefs: [{ relation: "gatepass.decision", digest: { sha256: decisionDigest } }],
    decision: {
      verdict,
      reasonCodes,
      humanReadableSummary: `GatePass ${doc.result} for ${doc.tool} ${doc.caseRef}`,
    },
    notChecked: [
      {
        field: "validity.expiresAt",
        reason: "the Decision Record has no expiry; this window is local",
        impact: "step 9 fails when the audit time is at or after the window",
      },
    ],
    decisionChangeConditions: [],
    privacy: { rawInputsIncluded: true },
    validity: { audience: [doc.namespaceId], nonce: doc.id, expiresAt: window },
    traceContext: trace,
  };
  if (doc.result === "revoked") predicate.actionOutcome = { status: "blocked" };
  const built = seal(predicate, binding, "decision", doc.id, AUDITOR_KEY, AUDITOR_PUB);
  return {
    binding,
    bytes: built.bytes,
    contentRoot: built.contentRoot,
    parametersDigest,
    decidedAt: doc.at,
    expiresAt: window,
    decisionMakerId: DECISION_MAKER,
    agentId: doc.agentId,
    approvalBytes: approval ?? undefined,
  };
}

export function exportOutcome(entry: unknown, decision: BuiltReceipt, binding: Binding): Uint8Array {
  const checked = verifyOutcomeEntry(entry);
  if (!checked.ok || !checked.entry) throw new Error(checked.errors.join(",") || "outcome_not_verifiable");
  const row = checked.entry;
  if (!row.decisionRecordId) throw new Error("outcome_without_decision");
  const effectBytes = Buffer.from(jcsPlain({ disposition: row.disposition, effect: row.effect, invoked: row.invoked }), "utf8");
  const entryBytes = canonical(row);
  const predicate = {
    schemaVersion: "0.1.0",
    outcomeId: row.id,
    decisionRef: { sha256: decision.contentRoot },
    executor: { id: decision.agentId },
    requestedActionDigest: { sha256: decision.parametersDigest },
    status: outcomeStatus(row),
    performedAt: row.at,
    effectDigest: { sha256: sha256(effectBytes) },
    policyPurpose: "outcome",
    limitations: [entryBytes, "GatePass shadow mode does not contact a counterparty. status partial or refused is not Case 3 executed."],
  };
  return seal(predicate, binding, "outcome", row.id, FIRM_KEY, FIRM_PUB).bytes;
}

export function verifyExportedDecision(
  bytes: Uint8Array,
  binding: Binding,
  t: string,
  args?: Record<string, unknown>,
  requireActive = false,
): { ok: boolean; step: string; message: string; record: DecisionRecordDoc | null } {
  const embedded = embeddedDecision(bytes, binding);
  const result = verifyDecision({
    bytes,
    binding,
    publicKey: AUDITOR_PUB,
    publicKeyB64: AUDITOR_B64,
    policy: samplePolicy(embedded?.agentId ?? "drafter-02"),
    signer: DECISION_MAKER,
    t,
    audience: embedded?.audience,
    nonce: embedded?.nonce,
    kase: embedded?.kase,
    action: embedded?.action,
    approval: embedded?.approval,
  });
  if (!result.ok || !embedded) return { ok: false, step: result.step, message: result.message, record: null };
  const recordCheck = verifyDecisionRecord(embedded.record, { args, requireActive });
  if (!recordCheck.ok) return { ok: false, step: "gatepass", message: recordCheck.errors.join(","), record: recordCheck.record };
  return { ok: true, step: "pass", message: result.message, record: recordCheck.record };
}

export function verifyExportedOutcome(
  bytes: Uint8Array,
  binding: Binding,
  decision: BuiltReceipt,
  t: string,
): { ok: boolean; step: string; message: string; entry: OutcomeEntry | null } {
  const result = verifyOutcome({
    bytes,
    binding,
    publicKey: FIRM_PUB,
    publicKeyB64: FIRM_B64,
    policy: samplePolicy(decision.agentId),
    executorId: decision.agentId,
    decisionBytes: decision.bytes,
    decisionBinding: decision.binding,
    decisionPublicKey: AUDITOR_PUB,
    decisionPublicKeyB64: AUDITOR_B64,
    decisionSigner: DECISION_MAKER,
    t,
    decisionAudience: audienceOf(decision.bytes, decision.binding),
    decisionNonce: nonceOf(decision.bytes, decision.binding),
    requireExecuted: false,
  });
  if (!result.ok || !result.predicate || !isRecord(result.predicate)) {
    return { ok: false, step: result.step, message: result.message, entry: null };
  }
  const limitations = result.predicate.limitations;
  const raw = Array.isArray(limitations) ? limitations.find((item) => typeof item === "string" && item.includes("gatepass.outcome")) : undefined;
  if (typeof raw !== "string") return { ok: false, step: "gatepass", message: "outcome entry is not in limitations", entry: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, step: "gatepass", message: "outcome entry is not JSON", entry: null };
  }
  const checked = verifyOutcomeEntry(parsed);
  if (!checked.ok) return { ok: false, step: "gatepass", message: checked.errors.join(","), entry: null };
  return { ok: true, step: "pass", message: result.message, entry: checked.entry };
}

function seal(
  predicate: Record<string, unknown>,
  binding: Binding,
  kind: "decision" | "outcome",
  id: string,
  seed: Uint8Array,
  pub: Uint8Array,
): { bytes: Uint8Array; contentRoot: string } {
  const type = kind === "decision" ? DECISION_TYPE : OUTCOME_TYPE;
  const prefix = kind === "decision" ? "decision:" : "outcome:";
  const payload =
    binding === "dsse"
      ? Buffer.from(
          jcsPlain({
            _type: STATEMENT,
            predicate,
            predicateType: type,
            subject: [{ digest: { sha256: sha256(jcsPlain(predicate)) }, name: `${prefix}${id}` }],
          }),
          "utf8",
        )
      : Buffer.from(jcsPlain({ predicate, type }), "utf8");
  if (binding === "dsse") {
    const signature = signBytes(concatPae(payload), seed);
    const envelope = {
      payload: Buffer.from(payload).toString("base64"),
      payloadType: PAYLOAD_TYPE,
      signatures: [{ keyid: b64(pub), sig: Buffer.from(signature).toString("base64") }],
    };
    return { bytes: Buffer.from(`${JSON.stringify(envelope, null, 2)}\n`, "utf8"), contentRoot: sha256(payload) };
  }
  const iss = kind === "decision" ? DECISION_MAKER : OUTCOME_SIGNER;
  const sub = `${prefix}${id}`;
  const kid = thumbprint(pub);
  const protectedHeader = encodeMap([
    { key: encodeInt(1n), value: encodeInt(-8n) },
    { key: encodeInt(3n), value: encodeTstr("application/json") },
    { key: encodeInt(4n), value: encodeBstr(kid) },
    {
      key: encodeInt(15n),
      value: encodeMap([
        { key: encodeInt(1n), value: encodeTstr(iss) },
        { key: encodeInt(2n), value: encodeTstr(sub) },
      ]),
    },
  ]);
  const body = sigStructure1(protectedHeader, payload);
  const signature = signBytes(body, seed);
  const message = encodeTag(
    18n,
    encodeArrayBytes([encodeBstr(protectedHeader), encodeMap([]), encodeBstr(payload), encodeBstr(signature)]),
  );
  return { bytes: message, contentRoot: sha256(payload) };
}

function encodeArrayBytes(parts: Uint8Array[]): Uint8Array {
  const head = parts.length < 24 ? Uint8Array.of((4 << 5) | parts.length) : Uint8Array.of((4 << 5) | 24, parts.length);
  const n = head.length + parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(n);
  out.set(head, 0);
  let i = head.length;
  for (const part of parts) {
    out.set(part, i);
    i += part.length;
  }
  return out;
}

function concatPae(payload: Uint8Array): Uint8Array {
  const prefix = Buffer.from(`DSSEv1 ${Buffer.byteLength(PAYLOAD_TYPE)} ${PAYLOAD_TYPE} ${payload.length} `);
  const out = new Uint8Array(prefix.length + payload.length);
  out.set(prefix, 0);
  out.set(payload, prefix.length);
  return out;
}

function thumbprint(pub: Uint8Array): Uint8Array {
  const encoded = encodeMap([
    { key: encodeInt(1n), value: encodeInt(1n) },
    { key: encodeInt(-1n), value: encodeInt(6n) },
    { key: encodeInt(-2n), value: encodeBstr(pub) },
  ]);
  return new Uint8Array(Buffer.from(sha256(encoded), "hex"));
}

function actionCanonical(doc: DecisionRecordDoc, args: Record<string, unknown>): string {
  return canonical({ v: 1, firmId: doc.firmId, agentId: doc.agentId, permitId: doc.permitId, tool: doc.tool, args });
}

function approvalRecord(doc: DecisionRecordDoc, parametersDigest: string, expiresAt: string): Uint8Array {
  const text = jcsPlain({
    actionDigest: { sha256: parametersDigest },
    approvalId: doc.receiptId,
    approvedAt: doc.at,
    approver: doc.approverId,
    session: doc.namespaceId,
    validUntil: expiresAt,
  });
  return Buffer.from(text, "utf8");
}

function outcomeStatus(entry: OutcomeEntry): "partial" | "refused" | "failed" {
  if (entry.disposition === "execution-error") return "failed";
  if (entry.disposition === "denied-not-executed" || entry.disposition === "approved-not-executed") return "refused";
  return "partial";
}

function plusHours(stamp: string, hours: number): string {
  const next = new Date(Date.parse(stamp) + hours * 60 * 60 * 1000);
  if (Number.isNaN(next.getTime())) throw new Error("time_invalid");
  return next.toISOString();
}

function isRecord(value: unknown): value is { [key: string]: unknown } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function payloadOf(bytes: Uint8Array, binding: Binding): unknown {
  if (binding === "dsse") {
    const text = Buffer.from(bytes).toString("utf8");
    const env = JSON.parse(text) as { payload?: string };
    if (!env.payload) return null;
    return JSON.parse(Buffer.from(env.payload, "base64").toString("utf8")) as unknown;
  }
  return null;
}

interface Embedded {
  record: unknown;
  action?: Uint8Array;
  approval?: Uint8Array;
  audience?: string;
  nonce?: string;
  kase: "" | "approval" | "declined";
  agentId: string;
}

function embeddedDecision(bytes: Uint8Array, binding: Binding): Embedded | null {
  const payload = binding === "cose" ? cosePayload(bytes) : payloadOf(bytes, "dsse");
  if (!isRecord(payload)) return null;
  const predicate = isRecord(payload.predicate) ? payload.predicate : null;
  if (!predicate) return null;
  const trace = isRecord(predicate.traceContext) ? predicate.traceContext : null;
  if (!trace || typeof trace.gatepassDecision !== "string") return null;
  const record = JSON.parse(trace.gatepassDecision) as unknown;
  const action = typeof trace.gatepassAction === "string" ? Buffer.from(trace.gatepassAction, "utf8") : undefined;
  const approval = typeof trace.gatepassApproval === "string" ? Buffer.from(trace.gatepassApproval, "utf8") : undefined;
  const validity = isRecord(predicate.validity) ? predicate.validity : {};
  const audience = Array.isArray(validity.audience) && typeof validity.audience[0] === "string" ? validity.audience[0] : undefined;
  const nonce = typeof validity.nonce === "string" ? validity.nonce : undefined;
  const decision = isRecord(predicate.decision) ? predicate.decision : {};
  const codes = Array.isArray(decision.reasonCodes) ? decision.reasonCodes : [];
  const kase = decision.verdict === "ALLOW" && codes.includes("user_approval") ? "approval" : decision.verdict === "DENY" || decision.verdict === "REFUSE" ? "declined" : "";
  const agent = isRecord(predicate.agent) && typeof predicate.agent.id === "string" ? predicate.agent.id : "";
  return { record, action, approval, audience, nonce, kase, agentId: agent };
}

function cosePayload(bytes: Uint8Array): unknown {
  const decoded = cborDecode(bytes);
  if (!isTag(decoded) || !Array.isArray(decoded.value)) return null;
  const payload = decoded.value[2];
  if (!(payload instanceof Uint8Array)) return null;
  return JSON.parse(Buffer.from(payload).toString("utf8")) as unknown;
}

function audienceOf(bytes: Uint8Array, binding: Binding): string | undefined {
  return embeddedDecision(bytes, binding)?.audience;
}

function nonceOf(bytes: Uint8Array, binding: Binding): string | undefined {
  return embeddedDecision(bytes, binding)?.nonce;
}
