export class CborError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CborError";
  }
}

export type Cbor = bigint | Uint8Array | string | boolean | null | Cbor[] | CborMap | CborTag;

export interface CborMap {
  kind: "map";
  pairs: Array<{ key: Cbor; value: Cbor }>;
}

export interface CborTag {
  kind: "tag";
  num: bigint;
  value: Cbor;
}

const MAX_INT = (1n << 63n) - 1n;

export function cborDecode(bytes: Uint8Array): Cbor {
  const r = new Reader(bytes);
  const value = r.item(0);
  if (r.i !== bytes.length) throw new CborError(`trailing bytes at ${r.i}`);
  return value;
}

export function isMap(value: unknown): value is CborMap {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array) && (value as CborMap).kind === "map";
}

export function isTag(value: Cbor): value is CborTag {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array) && (value as CborTag).kind === "tag";
}

export function mapGet(map: CborMap, key: bigint | string): Cbor | undefined {
  for (const pair of map.pairs) {
    if (typeof key === "bigint" && typeof pair.key === "bigint" && pair.key === key) return pair.value;
    if (typeof key === "string" && pair.key === key) return pair.value;
  }
  return undefined;
}

class Reader {
  i = 0;
  constructor(readonly b: Uint8Array) {}

  item(depth: number): Cbor {
    if (depth > 32) throw new CborError("nesting deeper than 32");
    const start = this.i;
    const head = this.head();
    const mt = head.mt;
    const v = head.v;
    if (mt === 0) {
      if (v > MAX_INT) throw new CborError(`integer out of range at ${start}`);
      return v;
    }
    if (mt === 1) {
      if (v > MAX_INT) throw new CborError(`integer out of range at ${start}`);
      return -1n - v;
    }
    if (mt === 2 || mt === 3) {
      if (v > BigInt(this.b.length - this.i)) throw new CborError(`string longer than the input at ${start}`);
      const n = Number(v);
      const slice = this.b.subarray(this.i, this.i + n);
      this.i += n;
      if (mt === 2) return new Uint8Array(slice);
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(slice);
      } catch {
        throw new CborError(`text string is not UTF-8 at ${start}`);
      }
    }
    if (mt === 4) {
      if (v > BigInt(this.b.length - this.i)) throw new CborError(`array longer than the input at ${start}`);
      const out: Cbor[] = [];
      for (let k = 0n; k < v; k += 1n) out.push(this.item(depth + 1));
      return out;
    }
    if (mt === 5) {
      if (v > BigInt(this.b.length - this.i)) throw new CborError(`map longer than the input at ${start}`);
      const pairs: CborMap["pairs"] = [];
      let prev: Uint8Array | null = null;
      for (let k = 0n; k < v; k += 1n) {
        const ks = this.i;
        const key = this.item(depth + 1);
        const enc = this.b.subarray(ks, this.i);
        if (prev && compare(prev, enc) >= 0) throw new CborError(`map keys not in deterministic order or duplicated at ${ks}`);
        prev = new Uint8Array(enc);
        pairs.push({ key, value: this.item(depth + 1) });
      }
      return { kind: "map", pairs };
    }
    if (mt === 6) {
      return { kind: "tag", num: v, value: this.item(depth + 1) };
    }
    if (v === 20n) return false;
    if (v === 21n) return true;
    if (v === 22n) return null;
    throw new CborError(`simple value ${v} at ${start}`);
  }

  head(): { mt: number; v: bigint } {
    if (this.i >= this.b.length) throw new CborError(`unexpected end at ${this.i}`);
    const ib = this.b[this.i] ?? 0;
    this.i += 1;
    const mt = ib >> 5;
    const ai = ib & 31;
    if (ai < 24) return { mt, v: BigInt(ai) };
    if (ai === 31) throw new CborError(`indefinite length at ${this.i - 1}`);
    if (ai > 27) throw new CborError(`reserved additional information at ${this.i - 1}`);
    if (mt === 7) throw new CborError(`floating-point or extended simple value at ${this.i - 1}`);
    const n = ai === 24 ? 1 : ai === 25 ? 2 : ai === 26 ? 4 : 8;
    if (this.i + n > this.b.length) throw new CborError(`unexpected end at ${this.i}`);
    let v = 0n;
    for (let i = 0; i < n; i += 1) v = (v << 8n) | BigInt(this.b[this.i + i] ?? 0);
    this.i += n;
    const min = n === 1 ? 24n : n === 2 ? 1n << 8n : n === 4 ? 1n << 16n : 1n << 32n;
    if (v < min) throw new CborError(`argument not in its shortest form at ${this.i - n - 1}`);
    return { mt, v };
  }
}

function compare(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

export function hasTag(value: Cbor): boolean {
  if (isTag(value)) return true;
  if (Array.isArray(value)) return value.some((item) => hasTag(item));
  if (isMap(value)) return value.pairs.some((pair) => hasTag(pair.key) || hasTag(pair.value));
  return false;
}

function head(mt: number, n: bigint): Uint8Array {
  if (n < 24n) return Uint8Array.of((mt << 5) | Number(n));
  if (n < 1n << 8n) return Uint8Array.of((mt << 5) | 24, Number(n));
  if (n < 1n << 16n) {
    const b = new Uint8Array(3);
    b[0] = (mt << 5) | 25;
    b[1] = Number((n >> 8n) & 0xffn);
    b[2] = Number(n & 0xffn);
    return b;
  }
  if (n < 1n << 32n) {
    const b = new Uint8Array(5);
    b[0] = (mt << 5) | 26;
    new DataView(b.buffer).setUint32(1, Number(n));
    return b;
  }
  const b = new Uint8Array(9);
  b[0] = (mt << 5) | 27;
  new DataView(b.buffer).setBigUint64(1, n);
  return b;
}

export function encodeInt(n: bigint): Uint8Array {
  if (n >= 0n) return head(0, n);
  return head(1, -1n - n);
}

export function encodeBstr(bytes: Uint8Array): Uint8Array {
  return concat(head(2, BigInt(bytes.length)), bytes);
}

export function encodeTstr(text: string): Uint8Array {
  const bytes = Buffer.from(text, "utf8");
  return concat(head(3, BigInt(bytes.length)), bytes);
}

export function encodeArray(parts: Uint8Array[]): Uint8Array {
  return concat(head(4, BigInt(parts.length)), ...parts);
}

export function encodeMap(entries: Array<{ key: Uint8Array; value: Uint8Array }>): Uint8Array {
  const sorted = [...entries].sort((a, b) => compare(a.key, b.key));
  for (let i = 1; i < sorted.length; i += 1) {
    if (compare(sorted[i - 1]?.key ?? new Uint8Array(), sorted[i]?.key ?? new Uint8Array()) === 0) {
      throw new CborError("duplicate map key");
    }
  }
  return concat(head(5, BigInt(sorted.length)), ...sorted.flatMap((entry) => [entry.key, entry.value]));
}

export function encodeTag(num: bigint, content: Uint8Array): Uint8Array {
  return concat(head(6, num), content);
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(n);
  let i = 0;
  for (const part of parts) {
    out.set(part, i);
    i += part.length;
  }
  return out;
}

export function sigStructure1(protectedHeader: Uint8Array, payload: Uint8Array): Uint8Array {
  return encodeArray([
    encodeTstr("Signature1"),
    encodeBstr(protectedHeader),
    encodeBstr(new Uint8Array()),
    encodeBstr(payload),
  ]);
}
