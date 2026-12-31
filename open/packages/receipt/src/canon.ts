import { jcs } from "./jcs.js";
import { CANON_JCS, CANON_LEGACY, legacyCanonical, type CanonId } from "./legacy.js";

export { CANON_JCS, CANON_LEGACY, type CanonId };

export function canonicalBytes(value: unknown, canon: CanonId = CANON_JCS): string {
  if (canon === CANON_LEGACY) return legacyCanonical(value);
  if (canon !== CANON_JCS) throw new Error("canon");
  return jcs(value);
}

export function parseCanon(value: unknown): CanonId {
  if (value === undefined || value === null || value === CANON_JCS) return CANON_JCS;
  if (value === CANON_LEGACY) return CANON_LEGACY;
  throw new Error("canon");
}
