/**
 * RFC 8785 JSON Canonicalization Scheme.
 *
 * Strings and numbers use the ECMAScript JSON.stringify rules the RFC requires.
 * Object keys are sorted by UTF-16 code units. No whitespace is emitted.
 * Lone surrogates, non-finite numbers, and values that are not JSON are rejected.
 */

const MAX_DEPTH = 64;
const BANNED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/**
 * The only canonicalizer in this repo. The kit re-exports it.
 * RFC 8785 serializes strings and numbers with ECMAScript JSON.stringify
 * and sorts object keys by UTF-16 code units.
 */
export function jcs(value: unknown): string {
  return JSON.stringify(order(value, 0));
}

function order(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) throw new Error("too_deep");
  if (value === null) return null;
  if (typeof value === "string") {
    rejectLoneSurrogates(value);
    return value;
  }
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non_finite");
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => order(item, depth + 1));
  if (isPlain(value)) {
    const keys = Object.keys(value).sort();
    const out: Record<string, unknown> = Object.create(null);
    for (const key of keys) {
      rejectLoneSurrogates(key);
      if (BANNED_KEYS.has(key)) throw new Error("bad_key");
      const child = value[key];
      if (child === undefined) continue;
      out[key] = order(child, depth + 1);
    }
    return out;
  }
  throw new Error("unsupported_type");
}

function rejectLoneSurrogates(value: string): void {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) throw new Error("lone_surrogate");
      i += 1;
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) throw new Error("lone_surrogate");
  }
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
