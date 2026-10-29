export const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
export const OPAQUE_ID = /^[A-Za-z0-9_-]{4,80}$/;
export const LOWER_ID = /^[a-z0-9_-]{3,64}$/;
export const TOOL_NAME = /^[a-z0-9_]{2,64}$/;
export const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{1,63}$/;
export const CASE_REF = /^[A-Z0-9-]{4,32}$/;
export const LABEL = /^[A-Za-z0-9 .(),'-]{2,80}$/;
export const ROLE = /^[a-z]{3,32}$/;
export const VERSION = /^v\d+\.\d+$/;
export const MODEL_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const DIGEST = /^sha256:[0-9a-f]{64}$/;
export const PUBLIC_KEY = /^[0-9a-f]{64}$/;
export const SIGNATURE = /^[0-9a-f]{128}$/;
export const REASON_CODE = /^[a-z0-9_]{2,64}$/;

export function parseTime(value: string): number | null {
  if (!ISO_UTC.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
