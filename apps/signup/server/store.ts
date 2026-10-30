import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { clipText, isEmail, normalizeRole, type Role } from "../src/email.js";

// Laptop: apps/signup/data/waitlist.jsonl. Production Netlify: the site blob
// store named gatepass-waitlist. Functions do not receive NETLIFY=true.
// netlifyFunctionEnv sets it when SITE_ID or AWS_LAMBDA_FUNCTION_NAME is set.
// Production addresses are not kept in process memory.

export interface SignupRow {
  email: string;
  role: Role | null;
  at: string;
  company?: string;
  useCase?: string;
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

const memory = new Set<string>();

export type Retention = "kept" | "demo";

function present(value: string | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

export function onNetlifyRuntime(env: NodeJS.ProcessEnv): boolean {
  return env.NETLIFY === "true" || present(env.SITE_ID) || present(env.AWS_LAMBDA_FUNCTION_NAME);
}

export function netlifyFunctionEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  if (env.NETLIFY === "true" || !onNetlifyRuntime(env)) return env;
  return { ...env, NETLIFY: "true" };
}

export function retentionMode(env: NodeJS.ProcessEnv): "file" | "neon" | "blob" | "demo" | "unconfigured" {
  if (env.WAITLIST_STORE === "neon") {
    return env.DATABASE_URL ? "neon" : "unconfigured";
  }
  if (env.WAITLIST_STORE === "file") return "file";
  if (env.WAITLIST_STORE === "demo") return "demo";
  const netlify = onNetlifyRuntime(env);
  if (env.WAITLIST_STORE === "blob") return netlify ? "blob" : "unconfigured";
  if (netlify) return "blob";
  if (env.VERCEL === "1") return "demo";
  return "file";
}

export async function remember(input: {
  email: string;
  role: unknown;
  company?: unknown;
  useCase?: unknown;
  at: string;
  file: string;
  env: NodeJS.ProcessEnv;
  memoryStore?: Set<string>;
}): Promise<{ status: "added" | "duplicate" | "invalid" | "unconfigured"; retention: Retention }> {
  const mode = retentionMode(input.env);
  if (mode === "unconfigured") return { status: "unconfigured", retention: "demo" };
  if (mode === "neon") {
    const status = await rememberNeon(input.env.DATABASE_URL ?? "", input.email, input.role, input.at, input.company, input.useCase);
    return { status, retention: "kept" };
  }
  if (mode === "blob") {
    const status = await rememberBlob(input.email, input.role, input.at, input.company, input.useCase);
    return { status, retention: "kept" };
  }
  if (mode === "demo") {
    const bucket = input.memoryStore ?? memory;
    const status = rememberMemory(bucket, input.email, input.role);
    return { status, retention: "demo" };
  }
  return {
    status: addSignup(input.file, input.email, input.role, input.at, {
      company: input.company,
      useCase: input.useCase,
    }),
    retention: "kept",
  };
}

function rememberMemory(bucket: Set<string>, email: string, role: unknown): "added" | "duplicate" | "invalid" {
  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return "invalid";
  void role;
  if (bucket.has(normalized)) return "duplicate";
  bucket.add(normalized);
  return "added";
}

async function rememberNeon(
  databaseUrl: string,
  email: string,
  role: unknown,
  at: string,
  company: unknown,
  useCase: unknown,
): Promise<"added" | "duplicate" | "invalid"> {
  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return "invalid";
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(databaseUrl);
  await sql`CREATE TABLE IF NOT EXISTS gatepass_waitlist (
    email text PRIMARY KEY,
    role text,
    created_at timestamptz NOT NULL
  )`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS company text`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS use_case text`;
  const row = signupRow(normalized, role, at, company, useCase);
  const rows = await sql`INSERT INTO gatepass_waitlist (email, role, company, use_case, created_at)
    VALUES (${row.email}, ${row.role}, ${row.company ?? null}, ${row.useCase ?? null}, ${at})
    ON CONFLICT (email) DO NOTHING
    RETURNING email`;
  return rows.length === 0 ? "duplicate" : "added";
}

async function rememberBlob(
  email: string,
  role: unknown,
  at: string,
  company: unknown,
  useCase: unknown,
): Promise<"added" | "duplicate" | "invalid"> {
  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return "invalid";
  const { getStore } = await import("@netlify/blobs");
  const store = getStore("gatepass-waitlist");
  const existing = await store.get(normalized);
  if (existing) return "duplicate";
  const row = signupRow(normalized, role, at, company, useCase);
  await store.set(normalized, JSON.stringify(row));
  return "added";
}

export function addSignup(
  file: string,
  email: string,
  role: unknown,
  at: string,
  extra?: { company?: unknown; useCase?: unknown },
): "added" | "duplicate" | "invalid" {
  const normalized = email.trim().toLowerCase();
  if (!isEmail(normalized)) return "invalid";
  const existing = readRows(file);
  if (existing.some((row) => row.email === normalized)) return "duplicate";
  const row = signupRow(normalized, role, at, extra?.company, extra?.useCase);
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(row)}\n`, "utf8");
  return "added";
}

function signupRow(email: string, role: unknown, at: string, company: unknown, useCase: unknown): SignupRow {
  const row: SignupRow = { email, role: normalizeRole(role), at };
  const firm = clipText(company, 80);
  const note = clipText(useCase, 240);
  if (firm) row.company = firm;
  if (note) row.useCase = note;
  return row;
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
