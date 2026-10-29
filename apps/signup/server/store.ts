import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { isEmail, normalizeRole, type Role } from "../src/email.js";

// Local file on purpose. A later host can move the list to Neon.
// See FREE_STACK.md. No key is required to run the page.

export interface SignupRow {
  email: string;
  role: Role | null;
  at: string;
}

export function allowRequest(
  ip: string,
  now: number,
  hits: Map<string, number[]>,
  limit = 5,
  windowMs = 60_000,
): boolean {
  const recent = (hits.get(ip) ?? []).filter((at) => now - at < windowMs);
  if (recent.length >= limit) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  return true;
}

export function addSignup(file: string, email: string, role: unknown, at: string): "added" | "duplicate" | "invalid" {
  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return "invalid";
  const existing = readRows(file);
  if (existing.some((row) => row.email === normalized)) return "duplicate";
  const row: SignupRow = { email: normalized, role: normalizeRole(role), at };
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(row)}\n`, "utf8");
  return "added";
}

function readRows(file: string): SignupRow[] {
  try {
    return readFileSync(file, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line) as SignupRow);
  } catch {
    return [];
  }
}
