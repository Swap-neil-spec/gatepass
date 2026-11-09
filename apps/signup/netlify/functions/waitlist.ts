import { connectLambda } from "@netlify/blobs";
import { handleWaitlist } from "../../server/handle.js";
import { netlifyFunctionEnv } from "../../server/store.js";

type FunctionEvent = Parameters<typeof connectLambda>[0] & {
  httpMethod?: string;
  body?: string | null;
};

export async function handler(event: FunctionEvent): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  try {
    connectLambda(event);
  } catch (error) {
    if (event.blobs) throw error;
  }
  const env = netlifyFunctionEnv(process.env);
  let body: unknown = {};
  if (event.httpMethod === "POST" && event.body) {
    try {
      body = JSON.parse(event.body) as unknown;
    } catch {
      body = {};
    }
  }
  const forwarded = event.headers?.["x-nf-client-connection-ip"] || event.headers?.["x-forwarded-for"];
  const origin = event.headers?.origin || event.headers?.Origin;
  const result = await handleWaitlist({
    method: event.httpMethod,
    ip: forwarded || "local",
    body,
    origin,
    rawLength: event.body?.length ?? 0,
    env,
    file: process.env.WAITLIST_FILE || "/tmp/gatepass-waitlist.jsonl",
  });
  return {
    statusCode: result.status,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(result.body),
  };
}
