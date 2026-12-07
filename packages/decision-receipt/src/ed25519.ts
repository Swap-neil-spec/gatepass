import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

const P = (1n << 255n) - 19n;
const L = (1n << 252n) + 27742317777372353535851937790883648493n;
const D = mod(-121665n * modPow(121666n, P - 2n, P));
const SQRT_M1 = modPow(2n, (P - 1n) >> 2n, P);

export class KeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyError";
  }
}

interface Point {
  X: bigint;
  Y: bigint;
  Z: bigint;
  T: bigint;
}

function mod(x: bigint): bigint {
  const r = x % P;
  return r >= 0n ? r : r + P;
}

function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

function identity(): Point {
  return { X: 0n, Y: 1n, Z: 1n, T: 0n };
}

function add(a: Point, b: Point): Point {
  const mul = (x: bigint, y: bigint) => mod(x * y);
  const A = mul(mod(a.Y - a.X), mod(b.Y - b.X));
  const B = mul(mod(a.Y + a.X), mod(b.Y + b.X));
  const C = mul(mul(mul(2n, a.T), b.T), D);
  const Dv = mul(mul(2n, a.Z), b.Z);
  const E = mod(B - A);
  const F = mod(Dv - C);
  const G = mod(Dv + C);
  const H = mod(B + A);
  return { X: mul(E, F), Y: mul(G, H), Z: mul(F, G), T: mul(E, H) };
}

function mulPoint(s: bigint, p: Point): Point {
  let q = identity();
  const bits = s.toString(2).length;
  for (let i = bits - 1; i >= 0; i -= 1) {
    q = add(q, q);
    if ((s >> BigInt(i)) & 1n) q = add(q, p);
  }
  return q;
}

function isIdentity(p: Point): boolean {
  return mod(p.X) === 0n && mod(p.Y - p.Z) === 0n;
}

function decodePoint(pub: Uint8Array): Point {
  if (pub.length !== 32) throw new KeyError("it is not 32 bytes long");
  let y = 0n;
  for (let i = 0; i < 32; i += 1) y |= BigInt(pub[i] ?? 0) << BigInt(8 * i);
  const sign = (y >> 255n) & 1n;
  y &= (1n << 255n) - 1n;
  if (y >= P) throw new KeyError("its y coordinate is not less than p");
  const y2 = mod(y * y);
  const u = mod(y2 - 1n);
  const v = mod(D * y2 + 1n);
  const v3 = mod(v * v * v);
  const v7 = mod(v3 * v3 * v);
  let x = mod(u * v3 * modPow(mod(u * v7), (P - 5n) >> 3n, P));
  const vx2 = mod(v * x * x);
  if (vx2 === u) {
    // recovered
  } else if (vx2 === mod(-u)) {
    x = mod(x * SQRT_M1);
  } else {
    throw new KeyError("it is not the encoding of a point");
  }
  if (x === 0n && sign === 1n) throw new KeyError("x is 0 and its sign bit is 1");
  if ((x & 1n) !== sign) x = mod(P - x);
  return { X: x, Y: y, Z: 1n, T: mod(x * y) };
}

export function checkPublicKey(pub: Uint8Array, what = "the expected key"): void {
  let point: Point;
  try {
    point = decodePoint(pub);
  } catch (error) {
    const message = error instanceof Error ? error.message : "decode";
    throw new KeyError(`${what} does not decode: ${message}`);
  }
  if (isIdentity(point)) throw new KeyError(`${what} is the identity point`);
  if (!isIdentity(mulPoint(L, point))) throw new KeyError(`${what} multiplied by L is not the identity point`);
}

const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function signBytes(message: Uint8Array, seed: Uint8Array): Uint8Array {
  const key = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
  return new Uint8Array(sign(null, message, key));
}

export function verifyBytes(message: Uint8Array, signature: Uint8Array, publicKey: Uint8Array): boolean {
  if (signature.length !== 64 || publicKey.length !== 32) return false;
  try {
    const key = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, publicKey]), format: "der", type: "spki" });
    return verify(null, message, key, signature);
  } catch {
    return false;
  }
}

export function publicFromSeed(seed: Uint8Array): Uint8Array {
  const key = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
  const der = createPublicKey(key).export({ format: "der", type: "spki" }) as Buffer;
  return new Uint8Array(der.subarray(der.length - 32));
}

export function b64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export function fromB64(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, "base64"));
}
