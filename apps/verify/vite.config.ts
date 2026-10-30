import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { recordEvent } from "../signup/server/events.js";

const specPath = path.resolve(__dirname, "../../docs/SPEC.md");
const eventsFile = fileURLToPath(new URL("../signup/data/events.jsonl", import.meta.url));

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
    {
      name: "events",
      configureServer(server: ViteDevServer) {
        server.middlewares.use((req, res, next) => {
          const url = req.url ?? "";
          if (!url.startsWith("/api/events")) {
            next();
            return;
          }
          void acceptEvent(req, res);
        });
      },
    },
  ],
  resolve: {
    alias: {
      "@gatepass/kit": path.resolve(__dirname, "../../packages/kit/src/index.ts"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});

async function acceptEvent(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let body: unknown = {};
  if (req.method === "POST") {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const raw = Buffer.concat(chunks).toString("utf8");
      body = raw ? (JSON.parse(raw) as unknown) : {};
    } catch {
      body = {};
    }
  }
  const result = await recordEvent({ method: req.method, body, env: process.env, file: eventsFile });
  res.statusCode = result.status;
  res.setHeader("content-type", "application/json");
  res.end(result.status === 204 ? "" : JSON.stringify({ ok: false }));
}
