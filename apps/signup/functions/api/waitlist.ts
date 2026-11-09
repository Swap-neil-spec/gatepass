import { decideWaitlist } from "../../server/decide.js";
import { rememberInBucket, rememberMemory, type WaitlistBlobStore } from "../../server/row.js";

interface KvBinding {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<unknown>;
}

export interface WaitlistEnv {
  WAITLIST?: KvBinding;
  WAITLIST_STORE?: string;
}

const hits = new Map<string, number[]>();
const memory = new Set<string>();

function kvStore(kv: KvBinding): WaitlistBlobStore {
  return {
    get: (key) => kv.get(key),
    set: (key, value) => kv.put(key, value),
  };
}

export async function onRequest(context: { request: Request; env: WaitlistEnv }): Promise<Response> {
  const { request, env } = context;
  let body: unknown = {};
  if (request.method === "POST") {
    try {
      body = await request.json();
    } catch {
      body = {};
    }
  }
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = request.headers.get("cf-connecting-ip") || forwarded?.split(",")[0]?.trim() || "local";
  const demo = env.WAITLIST_STORE?.trim() === "demo";
  const result = await decideWaitlist({
    method: request.method,
    ip,
    body,
    hits,
    env: { WAITLIST_STORE: demo ? "demo" : "kv" },
    save: async (fields) => {
      if (demo) {
        const status = rememberMemory(memory, fields.email, fields);
        return { status, retention: "sample" as const };
      }
      if (!env.WAITLIST) return { status: "unconfigured" as const, retention: "sample" as const };
      const status = await rememberInBucket(fields.email, fields.at, fields, kvStore(env.WAITLIST));
      return { status, retention: "kept" as const };
    },
  });
  return Response.json(result.body, {
    status: result.status,
    headers: { "cache-control": "no-store" },
  });
}
