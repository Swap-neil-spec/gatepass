import { createHash } from "node:crypto";
import nacl from "./vendor/nacl.js";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function sha256(data: Uint8Array | string): Buffer {
  const hash = createHash("sha256");
  hash.update(data);
  return hash.digest();
}

export function sha256Hex(data: Uint8Array | string): string {
  return sha256(data).toString("hex");
}

export function bytesOf(text: string): Buffer {
  return Buffer.from(text, "utf8");
}

export function base64urlEncode(data: Uint8Array): string {
  return Buffer.from(data)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function base64urlDecode(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  try {
    const buf = Buffer.from(padded.replaceAll("-", "+").replaceAll("_", "/"), "base64");
    if (buf.length === 0) return null;
    return buf;
  } catch {
    return null;
  }
}

/** Standard base64, no whitespace. Used by Keel revocation signatures. */
export function base64Decode(value: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  if (value.length % 4 !== 0) return null;
  const buf = Buffer.from(value, "base64");
  if (buf.length === 0) return null;
  return buf;
}

export function parsePublicKey(material: string): Uint8Array | null {
  const trimmed = material.trim();
  if (trimmed.includes("BEGIN PUBLIC KEY")) {
    const body = trimmed.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
    const der = Buffer.from(body, "base64");
    if (der.length !== ED25519_SPKI_PREFIX.length + 32) return null;
    for (let i = 0; i < ED25519_SPKI_PREFIX.length; i += 1) {
      if (der[i] !== ED25519_SPKI_PREFIX[i]) return null;
    }
    return der.subarray(ED25519_SPKI_PREFIX.length);
  }
  const raw = base64urlDecode(trimmed);
  if (!raw || raw.length !== 32) return null;
  return raw;
}

export function ed25519Verify(
  publicKey: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): boolean {
  if (publicKey.length !== 32 || signature.length !== 64) return false;
  try {
    return nacl.sign.detached.verify(
      new Uint8Array(message),
      new Uint8Array(signature),
      new Uint8Array(publicKey),
    ) === true;
  } catch {
    return false;
  }
}

export function hexEqual(left: string, right: string): boolean {
  if (!/^[0-9a-f]{64}$/.test(left) || !/^[0-9a-f]{64}$/.test(right)) return false;
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export function isLowerHex(value: string, chars: number): boolean {
  return new RegExp(`^[0-9a-f]{${chars}}$`).test(value);
}
