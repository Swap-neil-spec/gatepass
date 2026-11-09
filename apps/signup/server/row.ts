import { clipText, isEmail, normalizeRole, type Role } from "../src/email.js";
import {
  normalizeActionsPerDay,
  normalizeAgentStack,
  normalizeProduct,
  waitlistSlot,
  type ActionsPerDay,
  type Product,
} from "../src/qualify.js";

export interface SignupRow {
  email: string;
  role: Role | null;
  at: string;
  product: Product;
  company?: string;
  useCase?: string;
  agentStack?: string;
  actionsPerDay?: ActionsPerDay;
}

export interface WaitlistBlobStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
}

export interface RowFields {
  role?: unknown;
  at?: string;
  company?: unknown;
  useCase?: unknown;
  product?: unknown;
  agentStack?: unknown;
  actionsPerDay?: unknown;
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

export function buildSignupRow(email: string, fields: RowFields): SignupRow | null {
  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return null;
  const row: SignupRow = {
    email: normalized,
    role: normalizeRole(fields.role),
    at: fields.at ?? new Date().toISOString(),
    product: normalizeProduct(fields.product),
  };
  const firm = clipText(fields.company, 80);
  const note = clipText(fields.useCase, 240);
  const stack = normalizeAgentStack(fields.agentStack);
  const pace = normalizeActionsPerDay(fields.actionsPerDay);
  if (firm) row.company = firm;
  if (note) row.useCase = note;
  if (stack) row.agentStack = stack;
  if (pace) row.actionsPerDay = pace;
  return row;
}

export function rememberMemory(
  bucket: Set<string>,
  email: string,
  fields: RowFields,
): "added" | "duplicate" | "invalid" {
  const row = buildSignupRow(email, fields);
  if (!row) return "invalid";
  const key = waitlistSlot(row.email, row.product);
  if (bucket.has(key)) return "duplicate";
  bucket.add(key);
  return "added";
}

export async function rememberInBucket(
  email: string,
  at: string,
  fields: RowFields,
  bucket: WaitlistBlobStore,
): Promise<"added" | "duplicate" | "invalid"> {
  const row = buildSignupRow(email, { ...fields, at });
  if (!row) return "invalid";
  const key = waitlistSlot(row.email, row.product);
  const existing = await bucket.get(key);
  if (existing) return "duplicate";
  await bucket.set(key, JSON.stringify(row));
  return "added";
}
