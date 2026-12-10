import { createHash } from "node:crypto";

export const NIL_UUID = "00000000-0000-0000-0000-000000000000";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const RFC3339_RE =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/;
export const HASH_RE = /^sha256:[0-9a-f]{64}$/;
export const PROV_RE = /^(EXECUTED BY [A-Z0-9][A-Z0-9 ._-]*|OBSERVED VIA GATEWAY|LOGGED BY AGENT)$/;
export const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const TS_PARTS_RE =
  /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sha256Hex(bytes: Uint8Array | string): string {
  const hash = createHash("sha256");
  hash.update(typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes);
  return hash.digest("hex");
}

export function decodeCanonicalBase64(value: string): { raw: Buffer | null; error: string | null } {
  if (!B64_RE.test(value) || value.length % 4 !== 0) return { raw: null, error: "canonical_bytes is not valid base64" };
  const raw = Buffer.from(value, "base64");
  if (raw.toString("base64") !== value) return { raw: null, error: "canonical_bytes is not the canonical base64 spelling" };
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(raw);
  } catch {
    return { raw: null, error: "canonical_bytes is not valid UTF-8" };
  }
  return { raw, error: null };
}

export function validCalendarDateTime(value: string): boolean {
  const match = TS_PARTS_RE.exec(value.replace("Z", "+00:00"));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (year < 1 || year > 9999 || month < 1 || month > 12) return false;
  if (day < 1 || day > daysInMonth(year, month)) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  const offset = match[8] ?? "Z";
  if (offset !== "Z") {
    const offHour = Number(offset.slice(1, 3));
    const offMinute = Number(offset.slice(4, 6));
    if (offHour > 23 || offMinute > 59) return false;
    const sign = offset[0] === "-" ? -1 : 1;
    const total = sign * (offHour * 60 + offMinute);
    if (!(total > -1440 && total < 1440)) return false;
  }
  return true;
}

export function canonicalJson(value: unknown): string {
  return jsonAscii(JSON.stringify(sortKeys(value)));
}

export function findDuplicateMemberName(text: string): string | null {
  let index = 0;
  const stack: Array<{ obj: boolean; keys?: Set<string>; expectKey?: boolean }> = [];
  const skip = () => {
    while (index < text.length && " \t\n\r".includes(text[index] ?? "")) index += 1;
  };
  const readString = () => {
    index += 1;
    let out = "";
    while (index < text.length) {
      const char = text[index] ?? "";
      if (char === "\\") {
        const next = text[index + 1] ?? "";
        if (next === "u") {
          out += String.fromCharCode(Number.parseInt(text.slice(index + 2, index + 6), 16));
          index += 6;
        } else {
          const map: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
          out += map[next] ?? next;
          index += 2;
        }
      } else if (char === '"') {
        index += 1;
        return out;
      } else {
        out += char;
        index += 1;
      }
    }
    return out;
  };
  while (index < text.length) {
    skip();
    if (index >= text.length) break;
    const char = text[index] ?? "";
    const top = stack.at(-1);
    if (char === "{") {
      stack.push({ obj: true, keys: new Set(), expectKey: true });
      index += 1;
    } else if (char === "}" || char === "]") {
      stack.pop();
      index += 1;
    } else if (char === "[") {
      stack.push({ obj: false });
      index += 1;
    } else if (char === ",") {
      if (top?.obj) top.expectKey = true;
      index += 1;
    } else if (char === ":") {
      if (top?.obj) top.expectKey = false;
      index += 1;
    } else if (char === '"') {
      const name = readString();
      if (top?.obj && top.expectKey && top.keys) {
        if (top.keys.has(name)) return name;
        top.keys.add(name);
      }
    } else {
      while (index < text.length && !",}] \t\n\r".includes(text[index] ?? "")) index += 1;
    }
  }
  return null;
}

function daysInMonth(year: number, month: number): number {
  const days = [31, isLeap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[month - 1] ?? 0;
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (isObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort(compareCodePoints)) out[key] = sortKeys(value[key]);
    return out;
  }
  return value;
}

function compareCodePoints(left: string, right: string): number {
  const a = Array.from(left);
  const b = Array.from(right);
  const count = Math.min(a.length, b.length);
  for (let i = 0; i < count; i += 1) {
    const diff = (a[i] ?? "").codePointAt(0)! - (b[i] ?? "").codePointAt(0)!;
    if (diff) return diff;
  }
  return a.length - b.length;
}

function jsonAscii(value: string): string {
  return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u007F-\uD7FF\uE000-\uFFFF]/g, (char) => {
    let out = "";
    for (let i = 0; i < char.length; i += 1) out += `\\u${char.charCodeAt(i).toString(16).padStart(4, "0")}`;
    return out;
  });
}
