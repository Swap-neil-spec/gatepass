import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  timingSafeEqual,
  verify,
  type KeyObject,
} from "node:crypto";
import { actionHash } from "./approve.js";
import { canonical } from "./canonical.js";
import { verifyDecisionRecord, type DecisionRecordDoc } from "./decision-record.js";

export const PASSKEY_RP_ID = "localhost";
export const PASSKEY_ORIGIN = "http://localhost:4174";

const RP_ID_HASH = createHash("sha256").update(PASSKEY_RP_ID, "utf8").digest();

export interface ExactAction {
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}

export interface ApproverPasskey {
  approverId: string;
  credentialId: string;
  publicKey: string;
  alg: -7;
  revoked: boolean;
}

export interface PasskeyAssertion {
  v: 1;
  kind: "webauthn.get";
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  parametersDigest: string;
  rpId: typeof PASSKEY_RP_ID;
  origin: typeof PASSKEY_ORIGIN;
}

export interface PasskeyDecision {
  v: 1;
  kind: "gatepass.passkey-decision";
  record: DecisionRecordDoc;
  assertion: PasskeyAssertion;
}

export interface SoftwarePasskey {
  registration: ApproverPasskey;
  assertExactAction(action: ExactAction, decisionId: string): PasskeyAssertion;
}

export interface PasskeyCheck {
  ok: boolean;
  errors: string[];
}

export function actionParametersDigest(action: ExactAction): { hex: string; bytes: Uint8Array } {
  const text = canonical({
    v: 1,
    firmId: action.firmId,
    agentId: action.agentId,
    permitId: action.permitId,
    tool: action.tool,
    args: action.args,
  });
  const bytes = createHash("sha256").update(text, "utf8").digest();
  return { hex: bytes.toString("hex"), bytes };
}

export function createSoftwarePasskey(approverId: string): SoftwarePasskey {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spki = publicKey.export({ type: "spki", format: "der" });
  const registration: ApproverPasskey = {
    approverId,
    credentialId: randomBytes(16).toString("base64url"),
    publicKey: Buffer.from(spki).toString("base64url"),
    alg: -7,
    revoked: false,
  };
  let signCount = 0;
  return {
    registration,
    assertExactAction(action, decisionId) {
      signCount += 1;
      const digest = actionParametersDigest(action);
      const challenge = Buffer.from(digest.bytes).toString("base64url");
      const client = clientData(challenge, decisionId);
      const authData = authenticatorData(signCount);
      const signature = sign("sha256", Buffer.from(signedBytes(authData, client)), privateKey);
      return {
        v: 1,
        kind: "webauthn.get",
        credentialId: registration.credentialId,
        authenticatorData: Buffer.from(authData).toString("base64url"),
        clientDataJSON: Buffer.from(client).toString("base64url"),
        signature: Buffer.from(signature).toString("base64url"),
        parametersDigest: digest.hex,
        rpId: PASSKEY_RP_ID,
        origin: PASSKEY_ORIGIN,
      };
    },
  };
}

export function bindPasskeyDecision(record: DecisionRecordDoc, assertion: PasskeyAssertion): PasskeyDecision {
  return { v: 1, kind: "gatepass.passkey-decision", record, assertion };
}

export function verifyPasskeyDecision(value: unknown, action: ExactAction, keys: readonly ApproverPasskey[]): PasskeyCheck {
  const envelope = readEnvelope(value);
  if (!envelope) return { ok: false, errors: ["schema_invalid"] };
  const errors: string[] = [];
  const { record, assertion } = envelope;
  const recordCheck = verifyDecisionRecord(record, { args: action.args });
  if (!recordCheck.ok) {
    for (const error of recordCheck.errors) {
      if (error === "args_mismatch") push(errors, "args_mismatch");
      else push(errors, `record:${error}`);
    }
  }
  if (record.presence !== "webauthn_local") push(errors, "presence_mismatch");
  if (
    action.firmId !== record.firmId ||
    action.agentId !== record.agentId ||
    action.permitId !== record.permitId ||
    action.tool !== record.tool
  ) {
    push(errors, "action_mismatch");
  }
  if (record.approverId === null) push(errors, "approver_mismatch");

  const digest = actionParametersDigest(action);
  if (`sha256:${digest.hex}` !== record.actionHash || actionHash(action) !== record.actionHash) {
    push(errors, "args_mismatch");
  }

  const clientBytes = fromB64url(assertion.clientDataJSON);
  const authBytes = fromB64url(assertion.authenticatorData);
  const sigBytes = fromB64url(assertion.signature);
  if (!clientBytes || !authBytes || !sigBytes || authBytes.length !== 37) {
    push(errors, "schema_invalid");
    return finish(errors);
  }
  const client = readClientData(clientBytes);
  if (!client || client.type !== "webauthn.get" || client.origin !== PASSKEY_ORIGIN || client.crossOrigin !== false) {
    push(errors, "client_data");
  }
  if (!client || client.decisionId !== record.id) push(errors, "decision_mismatch");
  const challenge = client ? fromB64url(client.challenge) : null;
  if (!challenge || !equalBytes(challenge, digest.bytes)) push(errors, "challenge_mismatch");
  if (challenge && assertion.parametersDigest !== Buffer.from(challenge).toString("hex")) push(errors, "digest_mismatch");
  if (assertion.rpId !== PASSKEY_RP_ID || assertion.origin !== PASSKEY_ORIGIN) push(errors, "origin_mismatch");
  if (!equalBytes(authBytes.subarray(0, 32), RP_ID_HASH) || authBytes[32] !== 0x05) push(errors, "authenticator_data");

  const key = keys.find((item) => item.credentialId === assertion.credentialId && item.alg === -7);
  if (!key) {
    push(errors, "unknown_key");
    return finish(errors);
  }
  if (key.approverId !== record.approverId) push(errors, "approver_mismatch");
  if (key.revoked) push(errors, "revoked_key");
  const publicKey = keyFromSpki(key.publicKey);
  if (!publicKey || !verify("sha256", Buffer.from(signedBytes(authBytes, clientBytes)), publicKey, sigBytes)) {
    push(errors, "signature_mismatch");
  }
  return finish(errors);
}

function clientData(challenge: string, decisionId: string): Uint8Array {
  return Buffer.from(
    JSON.stringify({
      type: "webauthn.get",
      challenge,
      origin: PASSKEY_ORIGIN,
      crossOrigin: false,
      decisionId,
    }),
    "utf8",
  );
}

function authenticatorData(signCount: number): Uint8Array {
  const out = new Uint8Array(37);
  out.set(RP_ID_HASH, 0);
  out[32] = 0x05;
  new DataView(out.buffer).setUint32(33, signCount);
  return out;
}

function signedBytes(authenticatorDataBytes: Uint8Array, clientDataJSON: Uint8Array): Uint8Array {
  const hash = createHash("sha256").update(clientDataJSON).digest();
  const out = new Uint8Array(authenticatorDataBytes.length + hash.length);
  out.set(authenticatorDataBytes, 0);
  out.set(hash, authenticatorDataBytes.length);
  return out;
}

function readEnvelope(value: unknown): PasskeyDecision | null {
  if (!isRecord(value) || value.v !== 1 || value.kind !== "gatepass.passkey-decision") return null;
  if (!isRecord(value.record) || !isRecord(value.assertion)) return null;
  const assertion = value.assertion;
  if (assertion.v !== 1 || assertion.kind !== "webauthn.get") return null;
  if (typeof assertion.credentialId !== "string" || typeof assertion.authenticatorData !== "string") return null;
  if (typeof assertion.clientDataJSON !== "string" || typeof assertion.signature !== "string") return null;
  if (typeof assertion.parametersDigest !== "string" || !/^[0-9a-f]{64}$/.test(assertion.parametersDigest)) return null;
  if (assertion.rpId !== PASSKEY_RP_ID || assertion.origin !== PASSKEY_ORIGIN) return null;
  return { v: 1, kind: "gatepass.passkey-decision", record: value.record as unknown as DecisionRecordDoc, assertion: assertion as unknown as PasskeyAssertion };
}

function readClientData(bytes: Uint8Array): { type: unknown; challenge: string; origin: unknown; crossOrigin: unknown; decisionId: unknown } | null {
  try {
    const value = JSON.parse(Buffer.from(bytes).toString("utf8")) as unknown;
    if (!isRecord(value) || typeof value.challenge !== "string") return null;
    return {
      type: value.type,
      challenge: value.challenge,
      origin: value.origin,
      crossOrigin: value.crossOrigin,
      decisionId: value.decisionId,
    };
  } catch {
    return null;
  }
}

function keyFromSpki(publicKey: string): KeyObject | null {
  try {
    return createPublicKey({ key: Buffer.from(publicKey, "base64url"), format: "der", type: "spki" });
  } catch {
    return null;
  }
}

function fromB64url(value: string): Uint8Array | null {
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.length === 0 || Buffer.from(bytes).toString("base64url") !== value) return null;
    return bytes;
  } catch {
    return null;
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function push(errors: string[], code: string): void {
  if (!errors.includes(code)) errors.push(code);
}

function finish(errors: string[]): PasskeyCheck {
  return { ok: errors.length === 0, errors };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
