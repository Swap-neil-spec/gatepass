import { sha256 } from "@noble/hashes/sha256";
import { sha512 } from "@noble/hashes/sha512";
import { etc, getPublicKey, sign, verify } from "@noble/ed25519";

let ready = false;

interface NodeBinding {
  createPrivateKey(input: { key: JsonWebKey; format: "jwk" } | { key: Uint8Array; format: "der"; type: "spki" }): unknown;
  createPublicKey(input: { key: JsonWebKey; format: "jwk" } | { key: Uint8Array; format: "der"; type: "spki" }): unknown;
  sign(algorithm: null, data: Uint8Array, key: unknown): Uint8Array;
  verify(algorithm: null | string, data: Uint8Array, key: unknown, signature: Uint8Array): boolean;
}

type NodeProcess = {
  versions?: { node?: string };
  getBuiltinModule?: (id: string) => NodeBinding;
};

const privateKeys = new Map<string, unknown>();
const publicKeys = new Map<string, unknown>();
let nodeBinding: NodeBinding | null | undefined;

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

function builtinCrypto(): NodeBinding | null {
  if (nodeBinding !== undefined) return nodeBinding;
  nodeBinding = null;
  const proc = (globalThis as { process?: NodeProcess }).process;
  if (typeof proc?.versions?.node !== "string" || typeof proc.getBuiltinModule !== "function") return null;
  try {
    const binding = proc.getBuiltinModule("node:crypto");
    if (typeof binding?.sign !== "function" || typeof binding.verify !== "function") return null;
    nodeBinding = binding;
  } catch {
    nodeBinding = null;
  }
  return nodeBinding;
}

function ed25519Private(seed: Uint8Array, binding: NodeBinding): unknown {
  const id = etc.bytesToHex(seed);
  const cached = privateKeys.get(id);
  if (cached) return cached;
  ensureCrypto();
  const key = binding.createPrivateKey({
    key: {
      kty: "OKP",
      crv: "Ed25519",
      d: Buffer.from(seed).toString("base64url"),
      x: Buffer.from(getPublicKey(seed)).toString("base64url"),
    },
    format: "jwk",
  });
  privateKeys.set(id, key);
  return key;
}

function ed25519Public(publicKey: string, binding: NodeBinding): unknown {
  const cached = publicKeys.get(publicKey);
  if (cached) return cached;
  const key = binding.createPublicKey({
    key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(publicKey, "hex").toString("base64url") },
    format: "jwk",
  });
  publicKeys.set(publicKey, key);
  return key;
}

export function publicKeyHex(privateKey: Uint8Array): string {
  ensureCrypto();
  return etc.bytesToHex(getPublicKey(privateKey));
}

export function signText(text: string, privateKey: Uint8Array): string {
  const binding = builtinCrypto();
  if (binding) {
    const signature = binding.sign(null, utf8(text), ed25519Private(privateKey, binding));
    return Buffer.from(signature).toString("hex");
  }
  ensureCrypto();
  return etc.bytesToHex(sign(utf8(text), privateKey));
}

export function verifyText(text: string, signatureHex: string, publicKey: string): boolean {
  try {
    const binding = builtinCrypto();
    if (binding) {
      return binding.verify(null, utf8(text), ed25519Public(publicKey, binding), Buffer.from(signatureHex, "hex"));
    }
    ensureCrypto();
    return verify(etc.hexToBytes(signatureHex), utf8(text), etc.hexToBytes(publicKey));
  } catch {
    return false;
  }
}

/** Ed25519 verify through Node when it is available. Tests and the browser fallback use this. */
export function usingNodeCrypto(): boolean {
  return builtinCrypto() !== null;
}

export function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}
