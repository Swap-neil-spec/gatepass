import { createPublicKey, verify as verifyEd25519 } from "node:crypto";
import { etc, getPublicKey, verify } from "@noble/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import { sha512 } from "@noble/hashes/sha512";

let ready = false;

function ensureCrypto(): void {
  if (ready) return;
  etc.sha512Sync = (...messages) => sha512(etc.concatBytes(...messages));
  ready = true;
}

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function digest(text: string): string {
  return `sha256:${etc.bytesToHex(sha256(utf8(text)))}`;
}

const publicKeys = new Map<string, ReturnType<typeof createPublicKey>>();

export function verifyText(text: string, signatureHex: string, publicKey: string): boolean {
  try {
    let key = publicKeys.get(publicKey);
    if (!key) {
      key = createPublicKey({
        key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(publicKey, "hex").toString("base64url") },
        format: "jwk",
      });
      publicKeys.set(publicKey, key);
    }
    return verifyEd25519(null, Buffer.from(text), key, Buffer.from(signatureHex, "hex"));
  } catch {
    try {
      ensureCrypto();
      return verify(etc.hexToBytes(signatureHex), utf8(text), etc.hexToBytes(publicKey));
    } catch {
      return false;
    }
  }
}

export function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export function demoAuditorPublicKey(): string {
  ensureCrypto();
  const seed = sha256(utf8("gatepass synthetic demo key v1:auditor"));
  return etc.bytesToHex(getPublicKey(seed));
}
