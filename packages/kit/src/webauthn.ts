import { sha256 } from "@noble/hashes/sha256";
import { utf8 } from "./crypto.js";

export interface WebAuthnProof {
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  publicKey: string;
  alg: "ES256" | "Ed25519";
}

export interface WebAuthnCheck {
  ok: boolean;
  reason: string;
  signatureChecked: boolean;
}

interface NodeBinding {
  createPublicKey(input: { key: Uint8Array; format: "der"; type: "spki" }): unknown;
  verify(algorithm: null | string, data: Uint8Array, key: unknown, signature: Uint8Array): boolean;
}

const B64URL = /^[A-Za-z0-9_-]{1,8192}$/;
const PROOF_KEYS = ["alg", "authenticatorData", "clientDataJSON", "credentialId", "publicKey", "signature"];

export function webauthnChallenge(actionHash: string): string {
  return base64url(utf8(actionHash));
}

export function isWebAuthnProof(value: unknown): value is WebAuthnProof {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proof = value as Record<string, unknown>;
  if (Object.keys(proof).length !== PROOF_KEYS.length) return false;
  for (const key of PROOF_KEYS) {
    if (typeof proof[key] !== "string") return false;
  }
  if (proof.alg !== "ES256" && proof.alg !== "Ed25519") return false;
  return (
    B64URL.test(proof.credentialId as string) &&
    B64URL.test(proof.authenticatorData as string) &&
    B64URL.test(proof.clientDataJSON as string) &&
    B64URL.test(proof.signature as string) &&
    B64URL.test(proof.publicKey as string)
  );
}

export function verifyWebAuthnAssertion(
  proof: WebAuthnProof,
  actionHash: string,
  options: { origins?: readonly string[]; requireSignature?: boolean } = {},
): WebAuthnCheck {
  const clientBytes = base64urlDecode(proof.clientDataJSON);
  const authData = base64urlDecode(proof.authenticatorData);
  const signature = base64urlDecode(proof.signature);
  const spki = base64urlDecode(proof.publicKey);
  if (!clientBytes || !authData || !signature || !spki || authData.length < 37) {
    return { ok: false, reason: "proof_malformed", signatureChecked: false };
  }
  const flags = authData[32] ?? 0;
  if ((flags & 0x01) === 0 || (flags & 0x04) === 0) {
    return { ok: false, reason: "user_verification", signatureChecked: false };
  }
  let client: { type?: unknown; challenge?: unknown; origin?: unknown };
  try {
    client = JSON.parse(new TextDecoder().decode(clientBytes)) as { type?: unknown; challenge?: unknown; origin?: unknown };
  } catch {
    return { ok: false, reason: "client_data", signatureChecked: false };
  }
  if (client.type !== "webauthn.get" || client.challenge !== webauthnChallenge(actionHash)) {
    return { ok: false, reason: "challenge", signatureChecked: false };
  }
  if (typeof client.origin !== "string" || !originAllowed(client.origin, options.origins)) {
    return { ok: false, reason: "origin", signatureChecked: false };
  }
  const host = originHost(client.origin);
  if (!host || !bytesEqual(authData.subarray(0, 32), sha256(utf8(host)))) {
    return { ok: false, reason: "rp_id", signatureChecked: false };
  }
  const signed = concat(authData, sha256(clientBytes));
  const checked = verifySignature(proof.alg, spki, signed, signature);
  if (checked === null) {
    if (options.requireSignature) return { ok: false, reason: "verifier_unavailable", signatureChecked: false };
    return { ok: true, reason: "assertion_structure", signatureChecked: false };
  }
  if (!checked) return { ok: false, reason: "signature", signatureChecked: true };
  return { ok: true, reason: "assertion", signatureChecked: true };
}

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

export function base64urlDecode(value: string): Uint8Array | null {
  if (!B64URL.test(value)) return null;
  try {
    const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

function originAllowed(origin: string, allowed: readonly string[] | undefined): boolean {
  if (allowed && allowed.length > 0) return allowed.includes(origin);
  return isLoopbackOrigin(origin);
}

export function isLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

function originHost(origin: string): string | null {
  try {
    return new URL(origin).hostname;
  } catch {
    return null;
  }
}

function verifySignature(alg: WebAuthnProof["alg"], spki: Uint8Array, signed: Uint8Array, signature: Uint8Array): boolean | null {
  const binding = nodeBinding();
  if (!binding) return null;
  try {
    const key = binding.createPublicKey({ key: spki, format: "der", type: "spki" });
    if (alg === "Ed25519") return binding.verify(null, signed, key, signature);
    if (binding.verify("sha256", signed, key, signature)) return true;
    if (signature.length !== 64) return false;
    return binding.verify("sha256", signed, key, rawToDer(signature));
  } catch {
    return false;
  }
}

function nodeBinding(): NodeBinding | null {
  const proc = (globalThis as { process?: { versions?: { node?: string }; getBuiltinModule?: (id: string) => NodeBinding } }).process;
  if (typeof proc?.versions?.node !== "string" || typeof proc.getBuiltinModule !== "function") return null;
  try {
    const binding = proc.getBuiltinModule("node:crypto");
    return typeof binding?.verify === "function" ? binding : null;
  } catch {
    return null;
  }
}

function rawToDer(raw: Uint8Array): Uint8Array {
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

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}
