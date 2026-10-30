import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { onNetlifyRuntime } from "./store.js";

export const EVENT_NAMES = [
  "opened",
  "verified_valid",
  "verified_tampered",
  "verified_revoked",
  "verified_rejected",
  "tamper_flip",
  "share_copy",
  "issue_cta",
  "signup_submit",
] as const;

const ALLOWED = new Set<string>(EVENT_NAMES);

export async function recordEvent(input: {
  method: string | undefined;
  body: unknown;
  file: string;
  env: NodeJS.ProcessEnv;
}): Promise<{ status: number }> {
  if (input.method !== "POST") return { status: 405 };
  const name = eventName(input.body);
  if (!name) return { status: 400 };
  const row = { name, at: new Date().toISOString() };
  if (onNetlifyRuntime(input.env)) {
    const { getStore } = await import("@netlify/blobs");
    const store = getStore("gatepass-events");
    await store.set(`${row.at}-${randomId()}`, JSON.stringify(row));
    return { status: 204 };
  }
  mkdirSync(dirname(input.file), { recursive: true });
  appendFileSync(input.file, `${JSON.stringify(row)}\n`, "utf8");
  return { status: 204 };
}

function eventName(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const name = (body as { name?: unknown }).name;
  if (typeof name !== "string" || !ALLOWED.has(name)) return null;
  return name;
}

function randomId(): string {
  return Math.random().toString(16).slice(2, 10);
}
