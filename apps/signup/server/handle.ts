import { queueWaitlistConfirm } from "./confirm.js";
import { normalizeProduct } from "../src/qualify.js";
import { allowRequest, remember } from "./store.js";

const hits = new Map<string, number[]>();

export async function handleWaitlist(input: {
  method: string | undefined;
  ip: string;
  body: unknown;
  env: NodeJS.ProcessEnv;
  file: string;
  now?: number;
  hits?: Map<string, number[]>;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  if (input.method !== "POST") return { status: 405, body: { error: "Use POST." } };
  const bucket = input.hits ?? hits;
  if (!allowRequest(input.ip, input.now ?? Date.now(), bucket)) {
    return { status: 429, body: { error: "Too many attempts. Wait a minute." } };
  }
  const record =
    input.body && typeof input.body === "object"
      ? (input.body as {
          email?: unknown;
          role?: unknown;
          company?: unknown;
          useCase?: unknown;
          product?: unknown;
          agentStack?: unknown;
          actionsPerDay?: unknown;
        })
      : {};
  const email = typeof record.email === "string" ? record.email : "";
  const product = normalizeProduct(record.product);
  const saved = await remember({
    email,
    role: record.role,
    company: record.company,
    useCase: record.useCase,
    product,
    agentStack: record.agentStack,
    actionsPerDay: record.actionsPerDay,
    at: new Date().toISOString(),
    file: input.file,
    env: input.env,
  });
  if (saved.status === "invalid") return { status: 400, body: { error: "Enter a valid email." } };
  if (saved.status === "unconfigured") {
    const error =
      input.env.WAITLIST_STORE === "blob"
        ? "Blob storage only runs on Netlify. The address was not kept."
        : "The list is set to Neon, but DATABASE_URL is not set.";
    return { status: 503, body: { error } };
  }
  const confirm = queueWaitlistConfirm({ email: email.trim().toLowerCase(), product });
  return {
    status: 200,
    body: { ok: true, retention: saved.retention, product, confirm: confirm.channel },
  };
}
