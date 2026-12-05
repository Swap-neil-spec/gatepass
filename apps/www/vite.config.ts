import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { handleWaitlist } from "../signup/server/handle.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const specPath = path.resolve(root, "../../docs/SPEC.md");
const waitlistFile = fileURLToPath(new URL("../signup/data/waitlist.jsonl", import.meta.url));

const csp = "script-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'";

function securityHeaders(): Plugin {
  const apply = (server: ViteDevServer) => {
    server.middlewares.use((req, res, next) => {
      res.setHeader("Content-Security-Policy", csp);
      const pathOnly = (req.url ?? "").split("?")[0];
      if (pathOnly === "/mars" || pathOnly === "/mars/") {
        res.statusCode = 301;
        res.setHeader("Location", "/");
        res.end();
        return;
      }
      next();
    });
  };
  return {
    name: "gatepass-security",
    configureServer: apply,
    configurePreviewServer: apply,
  };
}

function specFile(): Plugin {
  const source = () => readFileSync(specPath);
  return {
    name: "gatepass-spec",
    configureServer(server) {
      server.middlewares.use("/SPEC.md", (_req, res) => {
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        res.end(source());
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "SPEC.md", source: source() });
    },
  };
}

export default defineConfig({
  envPrefix: ["VITE_", "GATEPASS_"],
  plugins: [
    specFile(),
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
  resolve: {
    alias: {
      "@gatepass/kit": path.resolve(root, "../../packages/kit/src/index.ts"),
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(root, "index.html"),
        verify: path.resolve(root, "verify/index.html"),
        signup: path.resolve(root, "signup/index.html"),
        trust: path.resolve(root, "trust/index.html"),
        earlyAccess: path.resolve(root, "early-access/index.html"),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4176,
    strictPort: true,
  },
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
    file: waitlistFile,
  });
  res.statusCode = result.status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(result.body));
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
