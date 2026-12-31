import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { clipText, isEmail, normalizeRole, type Role } from "../src/email.js";
import {
  normalizeActionsPerDay,
  normalizeAgentStack,
  normalizeProduct,
  waitlistSlot,
  type ActionsPerDay,
  type Product,
} from "../src/qualify.js";

// Laptop: apps/signup/data/waitlist.jsonl. Production Netlify: the site blob
// store named gatepass-waitlist. Functions do not receive NETLIFY=true.
// netlifyFunctionEnv sets it when SITE_ID or AWS_LAMBDA_FUNCTION_NAME is set.
// Production addresses are not kept in process memory.
// Dedup is email + product so one person can join GatePass and Guard.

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

export type Retention = "kept" | "sample";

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
  product?: unknown;
  agentStack?: unknown;
  actionsPerDay?: unknown;
  at: string;
  file: string;
  env: NodeJS.ProcessEnv;
  memoryStore?: Set<string>;
  blobs?: WaitlistBlobStore;
}): Promise<{ status: "added" | "duplicate" | "invalid" | "unconfigured"; retention: Retention }> {
  const mode = retentionMode(input.env);
  if (mode === "unconfigured") return { status: "unconfigured", retention: "sample" };
  const fields = {
    role: input.role,
    company: input.company,
    useCase: input.useCase,
    product: input.product,
    agentStack: input.agentStack,
    actionsPerDay: input.actionsPerDay,
  };
  if (mode === "neon") {
    const status = await rememberNeon(input.env.DATABASE_URL ?? "", input.email, input.at, fields);
    return { status, retention: "kept" };
  }
  if (mode === "blob") {
    const status = await rememberBlob(input.email, input.at, fields, input.blobs);
    return { status, retention: "kept" };
  }
  if (mode === "demo") {
    const bucket = input.memoryStore ?? memory;
    const status = rememberMemory(bucket, input.email, fields);
    return { status, retention: "sample" };
  }
  return { status: addSignup(input.file, input.email, input.role, input.at, fields), retention: "kept" };
}

function rememberMemory(
  bucket: Set<string>,
  email: string,
  fields: RowFields,
): "added" | "duplicate" | "invalid" {
  const row = signupRow(email, fields);
  if (!row) return "invalid";
  const key = waitlistSlot(row.email, row.product);
  if (bucket.has(key)) return "duplicate";
  bucket.add(key);
  return "added";
}

async function rememberNeon(
  databaseUrl: string,
  email: string,
  at: string,
  fields: RowFields,
): Promise<"added" | "duplicate" | "invalid"> {
  const row = signupRow(email, { ...fields, at });
  if (!row) return "invalid";
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(databaseUrl) as SqlTag;
  await ensureWaitlistTable(sql);
  const rows = await sql`INSERT INTO gatepass_waitlist
    (email, product, role, company, use_case, agent_stack, actions_per_day, created_at)
    VALUES (
      ${row.email},
      ${row.product},
      ${row.role},
      ${row.company ?? null},
      ${row.useCase ?? null},
      ${row.agentStack ?? null},
      ${row.actionsPerDay ?? null},
      ${at}
    )
    ON CONFLICT (email, product) DO NOTHING
    RETURNING email`;
  return rows.length === 0 ? "duplicate" : "added";
}

type SqlTag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>;

async function ensureWaitlistTable(sql: SqlTag): Promise<void> {
  await sql`CREATE TABLE IF NOT EXISTS gatepass_waitlist (
    email text PRIMARY KEY,
    role text,
    created_at timestamptz NOT NULL
  )`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS company text`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS use_case text`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS product text`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS agent_stack text`;
  await sql`ALTER TABLE gatepass_waitlist ADD COLUMN IF NOT EXISTS actions_per_day text`;
  await sql`UPDATE gatepass_waitlist SET product = 'gatepass' WHERE product IS NULL OR btrim(product) = ''`;
  await sql`ALTER TABLE gatepass_waitlist ALTER COLUMN product SET DEFAULT 'gatepass'`;
  await sql`ALTER TABLE gatepass_waitlist ALTER COLUMN product SET NOT NULL`;
  await sql`ALTER TABLE gatepass_waitlist DROP CONSTRAINT IF EXISTS gatepass_waitlist_pkey`;
  await sql`ALTER TABLE gatepass_waitlist DROP CONSTRAINT IF EXISTS gatepass_waitlist_email_product_key`;
  await sql`ALTER TABLE gatepass_waitlist ADD CONSTRAINT gatepass_waitlist_email_product_key PRIMARY KEY (email, product)`;
}

export async function rememberBlob(
  email: string,
  at: string,
  fields: RowFields,
  store?: WaitlistBlobStore,
): Promise<"added" | "duplicate" | "invalid"> {
  const row = signupRow(email, { ...fields, at });
  if (!row) return "invalid";
  const bucket = store ?? (await netlifyStore());
  const key = waitlistSlot(row.email, row.product);
  const existing = await bucket.get(key);
  if (existing) return "duplicate";
  await bucket.set(key, JSON.stringify(row));
  return "added";
}

async function netlifyStore(): Promise<WaitlistBlobStore> {
  const { getStore } = await import("@netlify/blobs");
  return getStore("gatepass-waitlist");
}

export function addSignup(
  file: string,
  email: string,
  role: unknown,
  at: string,
  extra?: RowFields,
): "added" | "duplicate" | "invalid" {
  const row = signupRow(email, { role, at, ...extra });
  if (!row) return "invalid";
  const existing = readRows(file);
  if (existing.some((saved) => saved.email === row.email && normalizeProduct(saved.product) === row.product)) {
    return "duplicate";
  }
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(row)}\n`, "utf8");
  return "added";
}

interface RowFields {
  role?: unknown;
  at?: string;
  company?: unknown;
  useCase?: unknown;
  product?: unknown;
  agentStack?: unknown;
  actionsPerDay?: unknown;
}

function signupRow(email: string, fields: RowFields): SignupRow | null {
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
