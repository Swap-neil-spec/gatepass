import { sha256 } from "@noble/hashes/sha256";
import { exactActionChallenge } from "@gatepass/receipt";
import { actionHash } from "./approve.js";
import { canonical } from "./canonical.js";
import { utf8 } from "./crypto.js";
import { verifyDecisionRecord, type DecisionRecordDoc } from "./decision-record.js";
import { base64url, base64urlDecode } from "./webauthn.js";

export const PASSKEY_RP_ID = "localhost";
export const PASSKEY_ORIGIN = "http://localhost:4174";
export const PASSKEY_PRODUCTION_RP_ID = "usegatepass.com";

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
  rpId: string;
  origin: string;
}

export interface PasskeyPage {
  hostname: string;
  origin: string;
}

export interface PasskeyVerifyOptions {
  origin?: string;
  rpId?: string;
  nonce?: Uint8Array;
  /** Set only after WebCrypto has checked the ES256 signature. Ignored when Node crypto is present. */
  signatureVerified?: boolean;
}

export function passkeyContext(page: PasskeyPage): { rpId: string; origin: string } | null {
  if (page.hostname === "localhost") {
    if (!localHttpOrigin(page.origin)) return null;
    return { rpId: PASSKEY_RP_ID, origin: page.origin };
  }
  if (!productionOrigin(page.origin, page.hostname)) return null;
  return { rpId: PASSKEY_PRODUCTION_RP_ID, origin: page.origin };
}

export interface PasskeyDecision {
  v: 1;
  kind: "gatepass.passkey-decision";
  record: DecisionRecordDoc;
  assertion: PasskeyAssertion;
}

export interface SoftwarePasskey {
  registration: ApproverPasskey;
  assertExactAction(action: ExactAction, nonce: Uint8Array): PasskeyAssertion;
}

export interface PasskeyCheck {
  ok: boolean;
  errors: string[];
}

interface EcKeyPair {
  publicKey: { export(options: { type: "spki"; format: "der" }): Uint8Array };
  privateKey: unknown;
}

interface NodeCrypto {
  generateKeyPairSync(type: "ec", options: { namedCurve: "P-256" }): EcKeyPair;
  randomBytes(size: number): Uint8Array;
  sign(algorithm: "sha256", data: Uint8Array, key: unknown): Uint8Array;
  verify(algorithm: "sha256", data: Uint8Array, key: unknown, signature: Uint8Array): boolean;
  createPublicKey(input: { key: Uint8Array; format: "der"; type: "spki" }): unknown;
  timingSafeEqual(left: Uint8Array, right: Uint8Array): boolean;
}

type NodeProcess = {
  versions?: { node?: string };
  getBuiltinModule?: (id: string) => NodeCrypto;
};

let rpIdHash: Uint8Array | null = null;

export { exactActionChallenge };

export function actionParametersDigest(action: ExactAction): { hex: string; bytes: Uint8Array } {
  const text = canonical({
    v: 1,
    firmId: action.firmId,
    agentId: action.agentId,
    permitId: action.permitId,
    tool: action.tool,
    args: action.args,
  });
  const bytes = sha256(utf8(text));
  return { hex: toHex(bytes), bytes };
}

export function createSoftwarePasskey(approverId: string): SoftwarePasskey {
  const node = nodeCrypto();
  if (!node) throw new Error("passkey_unavailable");
  const { publicKey, privateKey } = node.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spki = publicKey.export({ type: "spki", format: "der" });
  const registration: ApproverPasskey = {
    approverId,
    credentialId: base64url(node.randomBytes(16)),
    publicKey: base64url(bytesOf(spki)),
    alg: -7,
    revoked: false,
  };
  let signCount = 0;
  return {
    registration,
    assertExactAction(action, nonce) {
      if (!(nonce instanceof Uint8Array) || nonce.length < 16) throw new Error("nonce");
      signCount += 1;
      const digest = actionParametersDigest(action);
      const challenge = base64url(exactActionChallenge(action, nonce));
      const client = clientData(challenge, PASSKEY_ORIGIN);
      const authData = authenticatorData(signCount);
      const signature = node.sign("sha256", signedBytes(authData, client), privateKey);
      return {
        v: 1,
        kind: "webauthn.get",
        credentialId: registration.credentialId,
        authenticatorData: base64url(authData),
        clientDataJSON: base64url(client),
        signature: base64url(bytesOf(signature)),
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

export function passkeyAssertionFromBrowser(input: {
  credentialId: Uint8Array;
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  signature: Uint8Array;
  parametersDigest: string;
  origin: string;
  rpId?: string;
}): PasskeyAssertion {
  return {
    v: 1,
    kind: "webauthn.get",
    credentialId: base64url(input.credentialId),
    authenticatorData: base64url(input.authenticatorData),
    clientDataJSON: base64url(input.clientDataJSON),
    signature: base64url(input.signature),
    parametersDigest: input.parametersDigest,
    rpId: input.rpId ?? PASSKEY_RP_ID,
    origin: input.origin,
  };
}

export function verifyPasskeyDecision(
  value: unknown,
  action: ExactAction,
  keys: readonly ApproverPasskey[],
  options: PasskeyVerifyOptions = {},
): PasskeyCheck {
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
  if (!clientBytes || !authBytes || !sigBytes || authBytes.length < 37) {
    push(errors, "schema_invalid");
    return finish(errors);
  }
  const expectedOrigin = options.origin ?? PASSKEY_ORIGIN;
  const expectedRpId = options.rpId ?? (originHost(expectedOrigin) === "www.usegatepass.com" ? PASSKEY_PRODUCTION_RP_ID : originHost(expectedOrigin) || PASSKEY_RP_ID);
  const client = readClientData(clientBytes);
  if (!client || client.type !== "webauthn.get" || client.origin !== expectedOrigin || client.crossOrigin) {
    push(errors, "client_data");
  }
  const challenge = client ? fromB64url(client.challenge) : null;
  const host = originHost(expectedOrigin);
  if (!options.nonce || !challenge || !host || !challengeEquals(challenge, action, options.nonce)) {
    push(errors, "challenge_mismatch");
  }
  if (assertion.parametersDigest !== digest.hex) push(errors, "digest_mismatch");
  if (assertion.rpId !== expectedRpId || assertion.origin !== expectedOrigin) push(errors, "origin_mismatch");
  const flags = authBytes[32] ?? 0;
  if (!equalBytes(authBytes.subarray(0, 32), rpHashFor(expectedRpId)) || (flags & 0x05) !== 0x05) push(errors, "authenticator_data");

  const key = keys.find((item) => item.credentialId === assertion.credentialId && item.alg === -7);
  if (!key) {
    push(errors, "unknown_key");
    return finish(errors);
  }
  if (key.approverId !== record.approverId) push(errors, "approver_mismatch");
  if (key.revoked) push(errors, "revoked_key");
  const node = nodeCrypto();
  const publicKey = node ? keyFromSpki(node, key.publicKey) : null;
  const signed = signedBytes(authBytes, clientBytes);
  if (node && publicKey) {
    if (!signatureMatches(node, publicKey, signed, sigBytes)) push(errors, "signature_mismatch");
  } else if (!options.signatureVerified) {
    push(errors, "signature_mismatch");
  }
  return finish(errors);
}

function clientData(challenge: string, origin: string): Uint8Array {
  return utf8(
    JSON.stringify({
      type: "webauthn.get",
      challenge,
      origin,
      crossOrigin: false,
    }),
  );
}

function authenticatorData(signCount: number): Uint8Array {
  const out = new Uint8Array(37);
  out.set(rpHash(), 0);
  out[32] = 0x05;
  new DataView(out.buffer).setUint32(33, signCount);
  return out;
}

function signatureMatches(node: NodeCrypto, publicKey: unknown, signed: Uint8Array, signature: Uint8Array): boolean {
  try {
    if (node.verify("sha256", signed, publicKey, signature)) return true;
  } catch {
    // A browser ES256 signature may be raw r||s. The next check converts it.
  }
  if (signature.length !== 64) return false;
  try {
    return node.verify("sha256", signed, publicKey, derFromRaw(signature));
  } catch {
    return false;
  }
}

function derFromRaw(raw: Uint8Array): Uint8Array {
  const body = concat(derInt(raw.subarray(0, 32)), derInt(raw.subarray(32)));
  return concat(Uint8Array.of(0x30, body.length), body);
}

function derInt(part: Uint8Array): Uint8Array {
  let start = 0;
  while (start < part.length - 1 && part[start] === 0) start += 1;
  let slice = part.subarray(start);
  if ((slice[0] ?? 0) & 0x80) {
    const padded = new Uint8Array(slice.length + 1);
    padded.set(slice, 1);
    slice = padded;
  }
  const out = new Uint8Array(slice.length + 2);
  out[0] = 0x02;
  out[1] = slice.length;
  out.set(slice, 2);
  return out;
}

function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  const out = new Uint8Array(left.length + right.length);
  out.set(left, 0);
  out.set(right, left.length);
  return out;
}

function signedBytes(authenticatorDataBytes: Uint8Array, clientDataJSON: Uint8Array): Uint8Array {
  const hash = sha256(clientDataJSON);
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
  if (typeof assertion.rpId !== "string" || typeof assertion.origin !== "string" || !acceptedPage(assertion.origin, assertion.rpId)) return null;
  return {
    v: 1,
    kind: "gatepass.passkey-decision",
    record: value.record as unknown as DecisionRecordDoc,
    assertion: assertion as unknown as PasskeyAssertion,
  };
}

function readClientData(
  bytes: Uint8Array,
): { type: unknown; challenge: string; origin: unknown; crossOrigin: boolean } | null {
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!isRecord(value) || typeof value.type !== "string" || typeof value.challenge !== "string") return null;
    if (typeof value.origin !== "string") return null;
    if ("crossOrigin" in value && typeof value.crossOrigin !== "boolean") return null;
    return {
      type: value.type,
      challenge: value.challenge,
      origin: value.origin,
      crossOrigin: value.crossOrigin === true,
    };
  } catch {
    return null;
  }
}

function challengeEquals(challenge: Uint8Array, action: ExactAction, nonce: Uint8Array): boolean {
  try {
    const expected = exactActionChallenge(action, nonce);
    return equalBytes(challenge, expected);
  } catch {
    return false;
  }
}

function originHost(origin: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    return "";
  }
}

function keyFromSpki(node: NodeCrypto, publicKey: string): unknown | null {
  const bytes = fromB64url(publicKey);
  if (!bytes) return null;
  try {
    return node.createPublicKey({ key: bytes, format: "der", type: "spki" });
  } catch {
    return null;
  }
}

function fromB64url(value: string): Uint8Array | null {
  const bytes = base64urlDecode(value);
  if (!bytes || base64url(bytes) !== value) return null;
  return bytes;
}

function challengeBinds(challenge: Uint8Array, digest: Uint8Array): boolean {
  if (equalBytes(challenge, digest)) return true;
  if (challenge.length < digest.length + 16) return false;
  return equalBytes(challenge.subarray(0, digest.length), digest);
}

function acceptedPage(origin: string, rpId: string): boolean {
  if (rpId === PASSKEY_RP_ID && localHttpOrigin(origin)) return true;
  if (rpId !== PASSKEY_PRODUCTION_RP_ID) return false;
  try {
    return productionOrigin(origin, new URL(origin).hostname);
  } catch {
    return false;
  }
}

function productionOrigin(origin: string, hostname: string): boolean {
  if (hostname !== "usegatepass.com" && hostname !== "www.usegatepass.com") return false;
  try {
    const url = new URL(origin);
    return (
      url.protocol === "https:" &&
      url.hostname === hostname &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

function localHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      url.hostname === "localhost" &&
      url.username === "" &&
      url.password === "" &&
      url.pathname === "/" &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  const node = nodeCrypto();
  if (node) return node.timingSafeEqual(left, right);
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

function nodeCrypto(): NodeCrypto | null {
  const proc = (globalThis as { process?: NodeProcess }).process;
  if (typeof proc?.versions?.node !== "string" || typeof proc.getBuiltinModule !== "function") return null;
  try {
    const binding = proc.getBuiltinModule("node:crypto");
    if (typeof binding?.generateKeyPairSync !== "function" || typeof binding.sign !== "function") return null;
    if (typeof binding.verify !== "function" || typeof binding.timingSafeEqual !== "function") return null;
    return binding;
  } catch {
    return null;
  }
}

function rpHash(): Uint8Array {
  return rpHashFor(PASSKEY_RP_ID);
}

function rpHashFor(rpId: string): Uint8Array {
  if (rpId === PASSKEY_RP_ID && rpIdHash) return rpIdHash;
  const hash = sha256(utf8(rpId));
  if (rpId === PASSKEY_RP_ID) rpIdHash = hash;
  return hash;
}

function bytesOf(value: Uint8Array): Uint8Array {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) hex += byte.toString(16).padStart(2, "0");
  return hex;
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
