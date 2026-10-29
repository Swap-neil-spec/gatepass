import { handleWaitlist } from "../../server/handle.js";

type FunctionEvent = {
  httpMethod?: string;
  body?: string | null;
  headers?: Record<string, string | undefined>;
};

export async function handler(event: FunctionEvent): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  let body: unknown = {};
  if (event.httpMethod === "POST" && event.body) {
    try {
      body = JSON.parse(event.body) as unknown;
    } catch {
      body = {};
    }
  }
  const forwarded = event.headers?.["x-nf-client-connection-ip"] || event.headers?.["x-forwarded-for"];
  const result = await handleWaitlist({
    method: event.httpMethod,
    ip: forwarded || "local",
    body,
    env: process.env,
    file: process.env.WAITLIST_FILE || "/tmp/gatepass-waitlist.jsonl",
  });
  return {
    statusCode: result.status,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(result.body),
  };
}
