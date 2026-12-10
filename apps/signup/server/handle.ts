import { isEmail } from "../src/email.js";
import { normalizeProduct } from "../src/qualify.js";
import { queueWaitlistConfirm } from "./confirm.js";
import { allowKv, type RateKv } from "./rate-limit.js";
import { allowRequest, onNetlifyRuntime, remember, retentionMode } from "./store.js";

const hits = new Map<string, number[]>();
const GENERIC = "That request could not be saved.";
const MAX_BODY = 4_096;

const DEFAULT_ORIGINS = [
  "https://signup.usegatepass.com",
  "https://usegatepass.com",
  "https://www.usegatepass.com",
  "http://127.0.0.1:4175",
  "http://127.0.0.1:4176",
  "http://localhost:4175",
  "http://localhost:4176",
];

export function originAllowed(origin: string | undefined, env: NodeJS.ProcessEnv): boolean {
  if (!origin) return false;
  const extra = (env.GATEPASS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return [...DEFAULT_ORIGINS, ...extra].includes(origin);
}

export async function handleWaitlist(input: {
  method: string | undefined;
  ip: string;
  body: unknown;
  env: NodeJS.ProcessEnv;
  file: string;
  now?: number;
  hits?: Map<string, number[]>;
  origin?: string;
  rawLength?: number;
  rateKv?: RateKv;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (input.method !== "POST") return { status: 405, body: { error: "Use POST." } };
  if ((input.rawLength ?? 0) > MAX_BODY) return { status: 400, body: { error: GENERIC } };
  const now = input.now ?? Date.now();
  if (input.rateKv) {
    if (!(await allowKv(input.rateKv, input.ip, now))) return { status: 429, body: { error: "Too many attempts. Wait a minute." } };
  } else if (!allowRequest(input.ip, now, input.hits ?? hits)) {
    return { status: 429, body: { error: "Too many attempts. Wait a minute." } };
  }
  const record =
    input.body && typeof input.body === "object" && !Array.isArray(input.body)
      ? (input.body as {
          email?: unknown;
          role?: unknown;
          company?: unknown;
          useCase?: unknown;
          product?: unknown;
          agentStack?: unknown;
          actionsPerDay?: unknown;
          website?: unknown;
        })
      : {};
  if (typeof record.website === "string" && record.website.trim() !== "") return { status: 200, body: { ok: true } };
  const email = typeof record.email === "string" ? record.email.trim().toLowerCase() : "";
  if (!isEmail(email)) return { status: 400, body: { error: "Enter a valid email." } };
  const mode = retentionMode(input.env);
  const originRequired =
    input.env.GATEPASS_REQUIRE_ORIGIN === "1" ||
    (mode === "blob" && onNetlifyRuntime(input.env)) ||
    (mode === "neon" && Boolean(input.env.DATABASE_URL));
  if ((input.origin && !originAllowed(input.origin, input.env)) || (originRequired && !originAllowed(input.origin, input.env))) {
    return { status: 403, body: { error: GENERIC } };
  }
  const product = normalizeProduct(record.product);
  const saved = await remember({
    email,
    role: record.role,
    company: record.company,
    useCase: record.useCase,
    product,
    agentStack: record.agentStack,
    actionsPerDay: record.actionsPerDay,
    at: new Date(now).toISOString(),
    file: input.file,
    env: input.env,
  });
  if (saved.status === "invalid") return { status: 400, body: { error: "Enter a valid email." } };
  if (saved.status === "unconfigured") return { status: 503, body: { error: GENERIC } };
  const confirm = queueWaitlistConfirm({ email, product });
  return { status: 200, body: { ok: true, retention: saved.retention, product, confirm: confirm.channel } };
}
