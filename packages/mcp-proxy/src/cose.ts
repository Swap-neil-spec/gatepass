import { base64url } from "@gatepass/kit";

export interface ParsedPasskey {
  credentialId: string;
  publicKey: string;
  alg: "ES256" | "Ed25519";
}

const ED25519_PREFIX = Uint8Array.from([0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00]);
const P256_PREFIX = Uint8Array.from([
  0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce,
  0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04,
]);

export function parseAttestation(bytes: Uint8Array): ParsedPasskey | null {
  try {
    const decoded = decodeCbor(bytes, 0);
    if (!(decoded.value instanceof Map)) return null;
    const authData = decoded.value.get("authData");
    if (!(authData instanceof Uint8Array)) return null;
    return passkeyFromAuthData(authData);
  } catch {
    return null;
  }
}

export function passkeyFromAuthData(authData: Uint8Array): ParsedPasskey | null {
  if (authData.length < 37) return null;
  const flags = authData[32] ?? 0;
  if ((flags & 0x40) === 0) return null;
  if (authData.length < 55) return null;
  const idLength = ((authData[53] ?? 0) << 8) | (authData[54] ?? 0);
  const idStart = 55;
  const idEnd = idStart + idLength;
  if (idLength < 1 || idEnd > authData.length) return null;
  const credentialId = base64url(authData.subarray(idStart, idEnd));
  const cose = decodeCbor(authData.subarray(idEnd), 0);
  if (!(cose.value instanceof Map)) return null;
  const key = coseKey(cose.value);
  if (!key) return null;
  return { credentialId, publicKey: key.publicKey, alg: key.alg };
}

function coseKey(map: Map<unknown, unknown>): { publicKey: string; alg: "ES256" | "Ed25519" } | null {
  const kty = map.get(1);
  const crv = map.get(-1);
  const x = map.get(-2);
  const y = map.get(-3);
  if (!(x instanceof Uint8Array)) return null;
  if (kty === 1 && crv === 6 && x.length === 32) {
    return { alg: "Ed25519", publicKey: base64url(concat(ED25519_PREFIX, x)) };
  }
  if (kty === 2 && crv === 1 && x.length === 32 && y instanceof Uint8Array && y.length === 32) {
    return { alg: "ES256", publicKey: base64url(concat(P256_PREFIX, x, y)) };
  }
  return null;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function decodeCbor(data: Uint8Array, offset: number): { value: unknown; offset: number } {
  const byte = data[offset];
  if (byte === undefined) throw new Error("cbor");
  const major = byte >> 5;
  const info = byte & 0x1f;
  let pos = offset + 1;
  let length = info;
  if (info > 27) throw new Error("cbor");
  if (info === 24) {
    length = data[pos] ?? 0;
    pos += 1;
  } else if (info === 25) {
    length = ((data[pos] ?? 0) << 8) | (data[pos + 1] ?? 0);
    pos += 2;
  } else if (info === 26 || info === 27) {
    throw new Error("cbor");
  }
  if (major === 0) return { value: length, offset: pos };
  if (major === 1) return { value: -1 - length, offset: pos };
  if (major === 2 || major === 3) {
    const slice = data.subarray(pos, pos + length);
    if (slice.length !== length) throw new Error("cbor");
    if (major === 2) return { value: slice, offset: pos + length };
    return { value: new TextDecoder().decode(slice), offset: pos + length };
  }
  if (major === 4) {
    const items: unknown[] = [];
    for (let i = 0; i < length; i += 1) {
      const next = decodeCbor(data, pos);
      items.push(next.value);
      pos = next.offset;
    }
    return { value: items, offset: pos };
  }
  if (major === 5) {
    const map = new Map<unknown, unknown>();
    for (let i = 0; i < length; i += 1) {
      const key = decodeCbor(data, pos);
      const val = decodeCbor(data, key.offset);
      map.set(key.value, val.value);
      pos = val.offset;
    }
    return { value: map, offset: pos };
  }
  if (major === 7 && info === 20) return { value: false, offset: pos };
  if (major === 7 && info === 21) return { value: true, offset: pos };
  if (major === 7 && info === 22) return { value: null, offset: pos };
  throw new Error("cbor");
}
