import { cborDecode, concat, hasTag, isMap, isTag, mapGet, sigStructure1, type Cbor } from "./cbor.js";
import { checkPublicKey, verifyBytes } from "./ed25519.js";
import { checkPredicate, digestOf, getPath, parseTime } from "./fields.js";
import { Json, JsonError, asString, isObject, jcs, parseJson, sha256 } from "./jcs.js";
import { isStringOrURI } from "./uri.js";

export const DECISION_TYPE = "https://signed-evidence.org/receipts/decision/v0.1";
export const OUTCOME_TYPE = "https://signed-evidence.org/receipts/outcome/v0.1";
const STATEMENT_TYPE = "https://in-toto.io/Statement/v1";
const PAYLOAD_TYPE = "application/vnd.in-toto+json";
const B64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export type Binding = "dsse" | "cose";
export type ReceiptCase = "" | "approval" | "declined" | "executed";

export interface TrustPolicy {
  decision: Record<string, string[]>;
  outcome: Record<string, string[]>;
}

export interface DecisionInput {
  bytes: Uint8Array;
  binding: Binding;
  publicKey: Uint8Array;
  publicKeyB64: string;
  policy: TrustPolicy;
  signer: string;
  t: string;
  audience?: string;
  nonce?: string;
  kase?: ReceiptCase;
  action?: Uint8Array;
  approval?: Uint8Array;
}

export interface OutcomeInput {
  bytes: Uint8Array;
  binding: Binding;
  publicKey: Uint8Array;
  publicKeyB64: string;
  policy: TrustPolicy;
  executorId: string;
  effect?: Uint8Array;
  decisionBytes: Uint8Array;
  decisionBinding: Binding;
  decisionPublicKey: Uint8Array;
  decisionPublicKeyB64: string;
  decisionSigner: string;
  t: string;
  decisionAudience?: string;
  decisionNonce?: string;
  requireExecuted?: boolean;
}

export interface ReceiptResult {
  ok: boolean;
  step: string;
  message: string;
  contentRoot: string;
  predicateDigest: string;
  predicate: Json | null;
}

interface Opened {
  payload: Uint8Array;
  sub?: string;
}

export function verifyDecision(input: DecisionInput): ReceiptResult {
  if (!permits(input.policy.decision, input.publicKeyB64, input.signer)) {
    return fail("section 3.1", `the trust policy does not select this key for ${input.signer}`);
  }
  const opened = openReceipt(input.bytes, input.binding, input.publicKey, "decision");
  if (!opened.ok || !opened.predicate || !isObject(opened.predicate)) return opened;
  const predicate = opened.predicate;
  const signer = str(predicate, ["decisionMaker", "id"]);
  if (signer !== input.signer) return fail("step 8", `decisionMaker.id ${signer} is not ${input.signer}`);
  const t = parseTime(input.t);
  const decided = parseTime(str(predicate, ["decidedAt"]));
  const expires = parseTime(str(predicate, ["validity", "expiresAt"]));
  if (t === null || decided === null || expires === null || decided > t || t >= expires) {
    return fail("step 9", "T is not within decidedAt <= T < expiresAt");
  }
  const audience = getPath(predicate, ["validity", "audience"]);
  if (input.audience) {
    const found = Array.isArray(audience) && audience.some((item) => item === input.audience);
    if (!found) return fail("step 9", `audience does not contain ${input.audience}`);
  }
  const nonce = str(predicate, ["validity", "nonce"]);
  if (input.nonce && nonce !== input.nonce) return fail("step 9", `nonce ${nonce} is not ${input.nonce}`);
  const parameters = digestOf(getPath(predicate, ["proposedAction", "parametersDigest"]));
  if (input.action) {
    if (sha256(input.action) !== parameters) return fail("step 10", "action bytes do not match parametersDigest");
  }
  const verdict = str(predicate, ["decision", "verdict"]);
  const reasonCodes = getPath(predicate, ["decision", "reasonCodes"]);
  if (input.kase === "approval") {
    if (verdict !== "ALLOW") return fail("case 1", `verdict ${verdict}`);
    if (!Array.isArray(reasonCodes) || !reasonCodes.some((code) => code === "user_approval")) {
      return fail("case 1", "decision.reasonCodes lack user_approval");
    }
    const named = snapshotDigests(predicate, "approval record");
    if (named.length !== 1) return fail("case 1", `inputSnapshot names ${named.length} approval records`);
    if (!input.approval) return fail("case 1", "the approval record bytes must be supplied");
    if (sha256(input.approval) !== named[0]) return fail("case 1", "approval record does not hash to its digest");
    let approval: Json;
    try {
      approval = parseJson(input.approval);
    } catch {
      return fail("case 1", "approval record does not parse");
    }
    let serialized = "";
    try {
      serialized = jcs(approval, false);
    } catch (error) {
      return fail("case 1", error instanceof Error ? error.message : "approval record");
    }
    if (Buffer.from(serialized, "utf8").compare(Buffer.from(input.approval)) !== 0) {
      return fail("case 1", "approval record is not its own RFC 8785 serialization");
    }
    if (!isObject(approval)) return fail("case 1", "approval record is not a JSON object");
    for (const key of ["approvalId", "approver", "session", "actionDigest", "approvedAt", "validUntil"]) {
      if (!Object.hasOwn(approval, key)) return fail("case 1", `approval record lacks ${key}`);
    }
    for (const key of ["approvalId", "approver", "session"]) {
      if (typeof approval[key] !== "string" || approval[key] === "") return fail("case 1", `approval record ${key} is not a non-empty string`);
    }
    const actionDigest = digestOf(approval.actionDigest);
    if (!actionDigest) return fail("case 1", "approval record actionDigest is not a digest");
    if (actionDigest !== parameters) return fail("case 1", "approval names other action bytes");
    if (approval.approver !== str(predicate, ["principal", "id"])) return fail("case 1", "approver is not principal.id");
    const approvedAt = typeof approval.approvedAt === "string" ? parseTime(approval.approvedAt) : null;
    const validUntil = typeof approval.validUntil === "string" ? parseTime(approval.validUntil) : null;
    if (approvedAt === null || validUntil === null) return fail("case 1", "approvedAt or validUntil is not RFC 3339 UTC with Z");
    if (approvedAt > decided || decided > t || t >= expires || expires > validUntil) {
      return fail("case 1", "approvedAt <= decidedAt <= T < validity.expiresAt <= validUntil does not hold");
    }
  } else if (input.kase === "declined") {
    if (verdict !== "DENY" && verdict !== "REFUSE") return fail("case 2", `verdict ${verdict}`);
    if (Object.hasOwn(predicate, "actionOutcome")) {
      const outcome = predicate.actionOutcome;
      if (!isObject(outcome)) return fail("case 2", "actionOutcome is not an object");
      const status = typeof outcome.status === "string" ? outcome.status : "";
      if (status !== "notAttempted" && status !== "blocked" && status !== "refused") {
        return fail("case 2", `actionOutcome.status ${status}`);
      }
      if (outcome.performedAt != null || outcome.outcomeRef != null) {
        return fail("case 2", "actionOutcome names a performance or an outcome");
      }
    }
  } else if (input.kase === "executed") {
    if (verdict !== "ALLOW") return fail("case 3", `verdict ${verdict}`);
  } else if (input.kase) {
    return fail("call", `unknown case ${input.kase}`);
  }
  return opened;
}

export function verifyOutcome(input: OutcomeInput): ReceiptResult {
  const decision = verifyDecision({
    bytes: input.decisionBytes,
    binding: input.decisionBinding,
    publicKey: input.decisionPublicKey,
    publicKeyB64: input.decisionPublicKeyB64,
    policy: input.policy,
    signer: input.decisionSigner,
    t: input.t,
    audience: input.decisionAudience,
    nonce: input.decisionNonce,
    kase: "executed",
  });
  if (!decision.ok || !decision.predicate) {
    return { ...decision, step: decision.step.startsWith("decision ") ? decision.step : `decision ${decision.step}` };
  }
  const opened = openReceipt(input.bytes, input.binding, input.publicKey, "outcome");
  if (!opened.ok || !opened.predicate || !isObject(opened.predicate)) return mapOutcomeOpen(opened);
  const predicate = opened.predicate;
  const ref = digestOf(predicate.decisionRef);
  const requested = digestOf(predicate.requestedActionDigest);
  const parameters = digestOf(getPath(decision.predicate, ["proposedAction", "parametersDigest"]));
  if (ref !== decision.contentRoot) return fail("outcome step 4", "decisionRef is not the content root");
  if (!requested || requested !== parameters) return fail("outcome step 4", "requestedActionDigest is not the decision's parametersDigest");
  const executor = str(predicate, ["executor", "id"]);
  if (executor !== input.executorId) return fail("outcome step 5", `executor.id ${executor} is not the expected ${input.executorId}`);
  if (!permits(input.policy.outcome, input.publicKeyB64, executor)) {
    return fail("outcome step 5", `the trust policy does not permit this key to attest ${executor}`);
  }
  if (sameKey(input.publicKey, input.decisionPublicKey) || executor === str(decision.predicate, ["decisionMaker", "id"])) {
    return fail("outcome step 5", "outcome key or executor.id is the decision maker's");
  }
  const effect = digestOf(predicate.effectDigest);
  if (predicate.status === "executed" && !effect) return fail("outcome step 6", "status executed without effectDigest");
  if (input.effect) {
    if (!effect) return fail("outcome step 6", "effect bytes supplied but effectDigest absent");
    if (sha256(input.effect) !== effect) return fail("outcome step 6", "effect bytes do not match effectDigest");
  }
  const performed = parseTime(str(predicate, ["performedAt"]));
  const decided = parseTime(str(decision.predicate, ["decidedAt"]));
  const expires = parseTime(str(decision.predicate, ["validity", "expiresAt"]));
  if (performed === null || decided === null || expires === null || performed < decided || performed >= expires) {
    return fail("outcome step 7", "performedAt is not within decidedAt <= performedAt < expiresAt");
  }
  if (input.requireExecuted !== false && predicate.status !== "executed") {
    return fail("case 3", `outcome status ${String(predicate.status)} is not executed`);
  }
  return { ...opened, message: `bound to decision ${decision.contentRoot}` };
}

function mapOutcomeOpen(result: ReceiptResult): ReceiptResult {
  if (result.step === "step 6") return { ...result, step: "outcome step 2" };
  if (result.step.startsWith("step ")) return { ...result, step: "outcome step 1" };
  return { ...result, step: result.step.startsWith("outcome ") ? result.step : `outcome ${result.step}` };
}

function openReceipt(bytes: Uint8Array, binding: Binding, publicKey: Uint8Array, kind: "decision" | "outcome"): ReceiptResult {
  let opened: Opened;
  try {
    opened = binding === "dsse" ? openDsse(bytes, publicKey) : openCose(bytes, publicKey);
  } catch (error) {
    const step = error instanceof StepError ? error.step : "step 1";
    return fail(step, error instanceof Error ? error.message : "receipt");
  }
  let parsed: Json;
  try {
    parsed = parseJson(opened.payload);
  } catch (error) {
    return fail("step 4", error instanceof JsonError ? error.message : "payload does not parse");
  }
  let serialized = "";
  try {
    serialized = jcs(parsed, true);
  } catch (error) {
    return fail("step 4", error instanceof Error ? error.message : "canonical form");
  }
  if (Buffer.from(serialized, "utf8").compare(Buffer.from(opened.payload)) !== 0) {
    return fail("step 4", "payload is not its own RFC 8785 serialization");
  }
  const contentRoot = sha256(opened.payload);
  try {
    const statement = statementOf(parsed, kind, opened.sub);
    checkPredicate(statement.predicate, kind);
    return {
      ok: true,
      step: "pass",
      message: `content root ${contentRoot}`,
      contentRoot,
      predicateDigest: statement.predicateDigest,
      predicate: statement.predicate,
    };
  } catch (error) {
    const step = error instanceof StepError ? error.step : "step 7";
    return fail(step, error instanceof Error ? error.message : "statement");
  }
}

function statementOf(payload: Json, kind: "decision" | "outcome", sub: string | undefined): { predicate: Json; predicateDigest: string } {
  if (!isObject(payload)) throw new StepError("step 6", "payload is not an object");
  const want = kind === "decision" ? DECISION_TYPE : OUTCOME_TYPE;
  if (sub === undefined) {
    if (payload._type !== STATEMENT_TYPE) throw new StepError("step 6", `_type ${String(payload._type)}`);
    if (payload.predicateType !== want) throw new StepError("step 6", `predicateType ${String(payload.predicateType)}`);
    if (!isObject(payload.predicate)) throw new StepError("step 6", "predicate is not an object");
    if (!Array.isArray(payload.subject) || payload.subject.length !== 1 || !isObject(payload.subject[0])) {
      throw new StepError("step 6", "subject must have one entry");
    }
    const digest = digestOf(getPath(payload.subject[0], ["digest"]));
    const predicateDigest = sha256(jcs(payload.predicate, false));
    if (digest !== predicateDigest) throw new StepError("step 6", "subject digest is not SHA-256 of the predicate");
    return { predicate: payload.predicate, predicateDigest };
  }
  if (Object.keys(payload).length !== 2 || !Object.hasOwn(payload, "predicate") || !Object.hasOwn(payload, "type")) {
    throw new StepError("step 6", "payload must have exactly the members predicate and type");
  }
  if (payload.type !== want) throw new StepError("step 6", `type ${String(payload.type)}`);
  if (!isObject(payload.predicate)) throw new StepError("step 6", "predicate is not an object");
  const idName = kind === "decision" ? "decisionId" : "outcomeId";
  const prefix = kind === "decision" ? "decision:" : "outcome:";
  const id = payload.predicate[idName];
  if (typeof id !== "string" || id === "" || sub !== `${prefix}${id}`) {
    throw new StepError("step 6", `sub ${sub} is not ${prefix} followed by ${idName}`);
  }
  return { predicate: payload.predicate, predicateDigest: sha256(jcs(payload.predicate, false)) };
}

function openDsse(bytes: Uint8Array, publicKey: Uint8Array): Opened {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    throw new StepError("step 1", "envelope begins with a byte order mark");
  }
  let parsed: Json;
  try {
    parsed = parseJson(bytes);
  } catch (error) {
    throw new StepError("step 1", error instanceof Error ? `envelope is not JSON: ${error.message}` : "envelope is not JSON");
  }
  if (!isObject(parsed)) throw new StepError("step 1", "envelope is not an object");
  if (typeof parsed.payloadType !== "string" || typeof parsed.payload !== "string" || !Array.isArray(parsed.signatures)) {
    throw new StepError("step 1", "envelope lacks payload, payloadType or signatures");
  }
  if (parsed.payloadType !== PAYLOAD_TYPE) throw new StepError("step 1", `payloadType ${parsed.payloadType}`);
  for (let i = 0; i < parsed.signatures.length; i += 1) {
    const entry = parsed.signatures[i];
    if (!isObject(entry) || typeof entry.sig !== "string") throw new StepError("step 1", `signatures[${i}] has no string sig`);
  }
  let payload: Uint8Array;
  try {
    payload = strictB64(parsed.payload);
  } catch (error) {
    throw new StepError("step 2", error instanceof Error ? error.message : "payload");
  }
  try {
    checkPublicKey(publicKey);
  } catch (error) {
    throw new StepError("step 3", error instanceof Error ? error.message : "key");
  }
  const pae = concat(Buffer.from(`DSSEv1 ${Buffer.byteLength(PAYLOAD_TYPE)} ${PAYLOAD_TYPE} ${payload.length} `), payload);
  const verified = parsed.signatures.some((entry) => {
    if (!isObject(entry) || typeof entry.sig !== "string") return false;
    try {
      const sig = strictB64(entry.sig);
      return verifyBytes(pae, sig, publicKey);
    } catch {
      return false;
    }
  });
  if (!verified) throw new StepError("step 3", "no signature verifies under the expected key");
  return { payload };
}

function openCose(bytes: Uint8Array, publicKey: Uint8Array): Opened {
  let decoded: Cbor;
  try {
    decoded = cborDecode(bytes);
  } catch (error) {
    throw new StepError("step 1", error instanceof Error ? error.message : "cbor");
  }
  if (!isTag(decoded) || decoded.num !== 18n) throw new StepError("step 1", "receipt is not a COSE_Sign1 message with tag 18");
  if (!Array.isArray(decoded.value) || decoded.value.length !== 4) throw new StepError("step 1", "COSE_Sign1 is not an array of four elements");
  if (hasTag(decoded.value)) throw new StepError("step 1", "COSE_Sign1 holds a tag other than the outer tag 18");
  const [prot, unprot, payload, signature] = decoded.value;
  if (!(prot instanceof Uint8Array) || !isMap(unprot) || !(signature instanceof Uint8Array) || (payload !== null && !(payload instanceof Uint8Array))) {
    throw new StepError("step 1", "COSE_Sign1 elements have the wrong types");
  }
  let header: Cbor;
  try {
    header = cborDecode(prot);
  } catch (error) {
    throw new StepError("step 1", error instanceof Error ? error.message : "protected header");
  }
  if (!isMap(header) || header.pairs.length !== 4) throw new StepError("step 1", "protected header must hold exactly the labels 1, 3, 4 and 15");
  const labels = [1n, 3n, 4n, 15n];
  if (!header.pairs.every((pair, i) => pair.key === labels[i])) {
    throw new StepError("step 1", "protected header must hold exactly the labels 1, 3, 4 and 15");
  }
  if (mapGet(header, 1n) !== -8n) throw new StepError("step 1", "alg is not EdDSA (-8)");
  if (mapGet(header, 3n) !== "application/json") throw new StepError("step 1", "content type is not application/json");
  const kid = mapGet(header, 4n);
  if (!(kid instanceof Uint8Array) || kid.length === 0) throw new StepError("step 1", "kid is not a non-empty byte string");
  const claims = mapGet(header, 15n);
  if (!isMap(claims) || claims.pairs.length !== 2 || claims.pairs[0]?.key !== 1n || claims.pairs[1]?.key !== 2n) {
    throw new StepError("step 1", "CWT Claims must be a map with exactly iss (1) and sub (2)");
  }
  const iss = claims.pairs[0]?.value;
  const sub = claims.pairs[1]?.value;
  if (typeof iss !== "string" || typeof sub !== "string" || iss === "" || sub === "") {
    throw new StepError("step 1", "iss and sub must be non-empty text strings");
  }
  if ([...iss].length > 8192) throw new StepError("step 1", "iss is longer than 8192 characters");
  if (!isStringOrURI(iss)) throw new StepError("step 1", "iss contains a colon and is not a URI");
  if (!isStringOrURI(sub)) throw new StepError("step 1", "sub contains a colon and is not a URI");
  for (const pair of unprot.pairs) {
    if (typeof pair.key !== "bigint" && typeof pair.key !== "string") {
      throw new StepError("step 1", "unprotected header has a label that is neither an integer nor a text string");
    }
    if (pair.key === 2n) throw new StepError("step 1", "unprotected header contains crit (2)");
    if (pair.key === 1n || pair.key === 3n || pair.key === 4n || pair.key === 15n) {
      throw new StepError("step 1", `unprotected header repeats protected label ${pair.key}`);
    }
  }
  if (payload === null) throw new StepError("step 2", "payload is detached (nil)");
  try {
    checkPublicKey(publicKey);
  } catch (error) {
    throw new StepError("step 3", error instanceof Error ? error.message : "key");
  }
  const body = payload as Uint8Array;
  if (signature.length !== 64 || !verifyBytes(sigStructure1(prot, body), signature, publicKey)) {
    throw new StepError("step 3", "the signature does not verify under the expected key");
  }
  return { payload: body, sub };
}

function snapshotDigests(predicate: Json, name: string): string[] {
  if (!isObject(predicate) || !Array.isArray(predicate.inputSnapshot)) return [];
  const found: string[] = [];
  for (const entry of predicate.inputSnapshot) {
    if (isObject(entry) && entry.name === name) {
      const digest = digestOf(entry.digest);
      if (digest) found.push(digest);
    }
  }
  return found;
}

function str(value: Json, path: string[]): string {
  const found = getPath(value, path);
  return typeof found === "string" ? found : "";
}

function permits(table: Record<string, string[]>, key: string, id: string): boolean {
  return (table[key] ?? []).includes(id);
}

function sameKey(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

function strictB64(text: string): Uint8Array {
  if (!B64.test(text)) throw new Error("characters or padding outside Section 4 of RFC 4648");
  const raw = Buffer.from(text, "base64");
  if (raw.toString("base64") !== text) throw new Error("pad bits are not zero");
  return new Uint8Array(raw);
}

class StepError extends Error {
  constructor(
    readonly step: string,
    message: string,
  ) {
    super(message);
    this.name = "StepError";
  }
}

function fail(step: string, message: string): ReceiptResult {
  return { ok: false, step, message, contentRoot: "", predicateDigest: "", predicate: null };
}
