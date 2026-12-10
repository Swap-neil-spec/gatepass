import { createHash } from "node:crypto";

export interface RateKv {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<unknown>;
}

const LIMIT = 5;
const WINDOW_MS = 60_000;

/** Durable counter for a Cloudflare KV namespace. The key is a hash, not the raw address. */
export async function allowKv(kv: RateKv, ip: string, now: number, limit = LIMIT, windowMs = WINDOW_MS): Promise<boolean> {
  const key = `rl:${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
  const raw = await kv.get(key);
  let recent: number[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) recent = parsed.filter((item) => typeof item === "number" && now - item < windowMs);
    } catch {
      recent = [];
    }
  }
  if (recent.length >= limit) {
    await kv.put(key, JSON.stringify(recent), { expirationTtl: Math.ceil(windowMs / 1000) });
    return false;
  }
  recent.push(now);
  await kv.put(key, JSON.stringify(recent), { expirationTtl: Math.ceil(windowMs / 1000) });
  return true;
}
