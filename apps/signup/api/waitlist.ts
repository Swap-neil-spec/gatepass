import type { IncomingMessage, ServerResponse } from "node:http";
import { handleWaitlist } from "../server/handle.js";

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse): Promise<void> {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() || "local" : "local";
  const result = await handleWaitlist({
    method: req.method,
    ip,
    body: req.body,
    env: process.env,
    file: "/tmp/gatepass-waitlist.jsonl",
  });
  res.statusCode = result.status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(result.body));
}
