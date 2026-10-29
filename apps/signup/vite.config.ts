import { fileURLToPath } from "node:url";
import type { IncomingMessage, ServerResponse } from "node:http";
import { defineConfig, type ViteDevServer } from "vite";
import { isEmail, normalizeRole } from "./src/email.js";
import { addSignup, allowRequest } from "./server/store.js";

const hits = new Map<string, number[]>();
const file = fileURLToPath(new URL("./data/waitlist.jsonl", import.meta.url));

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
          if (!url.startsWith("/api/waitlist")) {
            next();
            return;
          }
          void handle(req, res);
        });
      },
    },
  ],
});

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") {
    send(res, 405, { error: "Use POST." });
    return;
  }
  const ip = req.socket.remoteAddress ?? "local";
  if (!allowRequest(ip, Date.now(), hits)) {
    send(res, 429, { error: "Too many attempts. Wait a minute." });
    return;
  }
  let raw = "";
  try {
    raw = await readBody(req);
  } catch {
    send(res, 400, { error: "Enter a valid email." });
    return;
  }
  let body: unknown = {};
  try {
    body = JSON.parse(raw) as unknown;
  } catch {
    body = {};
  }
  const record = body && typeof body === "object" ? (body as { email?: unknown; role?: unknown }) : {};
  const email = typeof record.email === "string" ? record.email : "";
  if (!isEmail(email)) {
    send(res, 400, { error: "Enter a valid email." });
    return;
  }
  addSignup(file, email, normalizeRole(record.role), new Date().toISOString());
  send(res, 200, { ok: true });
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
