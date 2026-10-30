import { connectLambda } from "@netlify/blobs";
import { recordEvent } from "../../server/events.js";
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
  let body: unknown = {};
  if (event.httpMethod === "POST" && event.body) {
    try {
      body = JSON.parse(event.body) as unknown;
    } catch {
      body = {};
    }
  }
  const result = await recordEvent({
    method: event.httpMethod,
    body,
    env: netlifyFunctionEnv(process.env),
    file: process.env.EVENTS_FILE || "/tmp/gatepass-events.jsonl",
  });
  return {
    statusCode: result.status,
    headers: { "content-type": "application/json" },
    body: result.status === 204 ? "" : JSON.stringify({ ok: false }),
  };
}
