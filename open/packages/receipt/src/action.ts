import { sha256 } from "@noble/hashes/sha256";
import { digest, sha256Hex, utf8 } from "./crypto.js";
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
 * WebAuthn challenge. The nonce is inside the hashed preimage, and it is required.
 * A challenge that is only the action hash does not bind this approval.
 */
export function exactActionChallenge(action: ExactAction, nonce: Uint8Array): Uint8Array {
  if (!(nonce instanceof Uint8Array) || nonce.length < 16 || nonce.length > 64) throw new Error("nonce");
  rejectBanned(action.args);
  const text = jcs({
    v: 1,
    firmId: action.firmId,
    agentId: action.agentId,
    permitId: action.permitId,
    tool: action.tool,
    args: action.args,
    nonce: base64Url(nonce),
  });
  return sha256(utf8(text));
}

export function canonicalArgs(value: unknown): Record<string, unknown> {
  const parsed = JSON.parse(jcs(value)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("arguments");
  return parsed as Record<string, unknown>;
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

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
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

