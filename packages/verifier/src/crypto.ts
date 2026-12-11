import { etc, getPublicKey, verify } from "@noble/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import { sha512 } from "@noble/hashes/sha512";

let ready = false;

interface NodeVerify {
  createPublicKey(input: { key: JsonWebKey; format: "jwk" }): {
    export(options: { format: "jwk" }): JsonWebKey;
  };
  verify(algorithm: null, data: Uint8Array, key: unknown, signature: Uint8Array): boolean;
}

type NodeProcess = {
  versions?: { node?: string };
  getBuiltinModule?: (id: string) => NodeVerify;
};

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

const publicKeys = new Map<string, ReturnType<NodeVerify["createPublicKey"]>>();

function nodeCrypto(): NodeVerify | null {
  const proc = (globalThis as { process?: NodeProcess }).process;
  if (typeof proc?.versions?.node !== "string" || typeof proc.getBuiltinModule !== "function") return null;
  try {
    const binding = proc.getBuiltinModule("node:crypto");
    if (typeof binding?.createPublicKey !== "function" || typeof binding.verify !== "function") return null;
    return binding;
  } catch {
    return null;
  }
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export function verifyText(text: string, signatureHex: string, publicKey: string): boolean {
  try {
    const binding = nodeCrypto();
    if (binding) {
      let key = publicKeys.get(publicKey);
      if (!key) {
        key = binding.createPublicKey({
          key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(hexToBytes(publicKey)).toString("base64url") },
          format: "jwk",
        });
        publicKeys.set(publicKey, key);
      }
      return binding.verify(null, utf8(text), key, hexToBytes(signatureHex));
    }
    ensureCrypto();
    return verify(etc.hexToBytes(signatureHex), utf8(text), etc.hexToBytes(publicKey));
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
