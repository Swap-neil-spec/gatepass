import { sha256 } from "@noble/hashes/sha256";
import { sha512 } from "@noble/hashes/sha512";
import { etc, getPublicKey, sign, verify } from "@noble/ed25519";

let ready = false;

export function ensureCrypto(): void {
  if (ready) return;
  etc.sha512Sync = (...messages) => sha512(etc.concatBytes(...messages));
  ready = true;
}

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function sha256Hex(text: string): string {
  return etc.bytesToHex(sha256(utf8(text)));
}

export function digest(text: string): string {
  return `sha256:${sha256Hex(text)}`;
}

export function publicKeyHex(privateKey: Uint8Array): string {
  ensureCrypto();
  return etc.bytesToHex(getPublicKey(privateKey));
}

export function signText(text: string, privateKey: Uint8Array): string {
  ensureCrypto();
  return etc.bytesToHex(sign(utf8(text), privateKey));
}

export function verifyText(text: string, signatureHex: string, publicKey: string): boolean {
  try {
    ensureCrypto();
    return verify(etc.hexToBytes(signatureHex), utf8(text), etc.hexToBytes(publicKey));
  } catch {
    return false;
  }
}

export function randomBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytes;
}

export function randomId(prefix: string): string {
  const hex = etc.bytesToHex(randomBytes(16));
  return `${prefix}_${hex}`.slice(0, 80);
}

export function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}
