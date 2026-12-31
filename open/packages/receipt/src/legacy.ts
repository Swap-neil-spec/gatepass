/**
 * Legacy sorted-key canonical JSON used by packages/kit on main before RFC 8785.
 *
 * Depth limit 8. Object keys sorted by UTF-16 code units. No lone-surrogate check.
 * New records must not use this form. Verification of a record whose bytes differ
 * from JCS is allowed only through the explicit path labeled canon: "legacy-sorted-json".
 */

const BAD_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_DEPTH = 8;

export const CANON_JCS = "jcs" as const;
export const CANON_LEGACY = "legacy-sorted-json" as const;
export type CanonId = typeof CANON_JCS | typeof CANON_LEGACY;

export function legacyCanonical(value: unknown): string {
  return JSON.stringify(normalize(value, 0));
}

function normalize(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) throw new Error("too_deep");
  if (value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non_finite");
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => normalize(item, depth + 1));
  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (BAD_KEYS.has(key)) throw new Error("bad_key");
      const child = source[key];
      if (child === undefined) continue;
      out[key] = normalize(child, depth + 1);
    }
    return out;
  }
  throw new Error("unsupported_type");
}
