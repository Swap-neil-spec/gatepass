import { digest, sha256Hex } from "./crypto.js";
import { jcs } from "./jcs.js";

export interface ExactAction {
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}

const BANNED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/**
 * SHA-256 of the JCS bytes of `{ v, firmId, agentId, permitId, tool, args }`.
 * The preimage matches the kit action hash when both accept the value.
 */
export function actionHash(action: ExactAction): string {
  rejectBanned(action.args);
  return digest(jcs({ v: 1, firmId: action.firmId, agentId: action.agentId, permitId: action.permitId, tool: action.tool, args: action.args }));
}

export function argsHash(args: Record<string, unknown>): string {
  rejectBanned(args);
  return digest(jcs(args));
}

export function actionDigestBytes(action: ExactAction): Uint8Array {
  const hex = actionHash(action).slice("sha256:".length);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * WebAuthn challenge: the 32-byte action hash, then the nonce.
 * The nonce is 16 to 64 bytes so a signed challenge cannot be replayed.
 */
export function exactActionChallenge(action: ExactAction, nonce: Uint8Array): Uint8Array {
  if (nonce.length < 16 || nonce.length > 64) throw new Error("nonce");
  const digestBytes = actionDigestBytes(action);
  const out = new Uint8Array(digestBytes.length + nonce.length);
  out.set(digestBytes, 0);
  out.set(nonce, digestBytes.length);
  return out;
}

export function challengeBinds(challenge: Uint8Array, action: ExactAction, nonce: Uint8Array): boolean {
  const expected = exactActionChallenge(action, nonce);
  if (challenge.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= (challenge[i] ?? 0) ^ (expected[i] ?? 0);
  return diff === 0;
}

export function hashToken(token: string): string {
  return sha256Hex(token);
}

function rejectBanned(value: unknown, depth = 0): void {
  if (depth > 64) throw new Error("too_deep");
  if (Array.isArray(value)) {
    for (const item of value) rejectBanned(item, depth + 1);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (BANNED_KEYS.has(key)) throw new Error("bad_key");
    rejectBanned((value as Record<string, unknown>)[key], depth + 1);
  }
}

