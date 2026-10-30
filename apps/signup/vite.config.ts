import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type ViteDevServer } from "vite";
import { handleWaitlist } from "./server/handle.js";
import { recordEvent } from "./server/events.js";

const file = fileURLToPath(new URL("./data/waitlist.jsonl", import.meta.url));
const eventsFile = fileURLToPath(new URL("./data/events.jsonl", import.meta.url));

export default defineConfig({
  envPrefix: ["VITE_", "GATEPASS_"],
  server: {
    host: "127.0.0.1",
    port: 4175,
    strictPort: true,
  },
  plugins: [
    {
      name: "waitlist",
      configureServer(server: ViteDevServer) {
        server.middlewares.use((req, res, next) => {
          const url = req.url ?? "";
          if (!url.startsWith("/api/waitlist") && !url.startsWith("/api/events")) {
            next();
            return;
          }
          void handle(req, res, url.startsWith("/api/events"));
        });
      },
    },
  ],
});

async function handle(req: IncomingMessage, res: ServerResponse, events = false): Promise<void> {
  let body: unknown = {};
  if (req.method === "POST") {
    try {
      const raw = await readBody(req);
      body = raw ? (JSON.parse(raw) as unknown) : {};
    } catch {
      body = {};
    }
  }
  if (events) {
    const result = await recordEvent({ method: req.method, body, env: process.env, file: eventsFile });
    res.statusCode = result.status;
    res.setHeader("content-type", "application/json");
    res.end(result.status === 204 ? "" : JSON.stringify({ ok: false }));
    return;
  }
  const result = await handleWaitlist({
    method: req.method,
    ip: req.socket.remoteAddress ?? "local",
    body,
    env: process.env,
    file,
  });
  send(res, result.status, result.body);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 2000) {
        reject(new Error("large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}
