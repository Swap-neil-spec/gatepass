import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";

const csp = "script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

function securityHeaders(): Plugin {
  const apply = (server: ViteDevServer) => {
    server.middlewares.use((_req, res, next) => {
      res.setHeader("Content-Security-Policy", csp);
      next();
    });
  };
  return {
    name: "gatepass-security",
    configureServer: apply,
    configurePreviewServer: apply,
  };
}
import { handleWaitlist } from "./server/handle.js";

const root = path.dirname(fileURLToPath(import.meta.url));

const file = fileURLToPath(new URL("./data/waitlist.jsonl", import.meta.url));

export default defineConfig({
  envPrefix: ["VITE_", "GATEPASS_"],
  resolve: {
    alias: {
      "@gatepass/kit": path.resolve(root, "../../packages/kit/src/index.ts"),
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(root, "index.html"),
        mint: path.resolve(root, "mint/index.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4175,
    strictPort: true,
  },
  plugins: [
    securityHeaders(),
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
  let body: unknown = {};
  if (req.method === "POST") {
    try {
      const raw = await readBody(req);
      body = raw ? (JSON.parse(raw) as unknown) : {};
    } catch {
      body = {};
    }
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
