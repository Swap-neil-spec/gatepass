import { readFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const specPath = path.resolve(__dirname, "../../docs/SPEC.md");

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
  plugins: [specFile()],
  build: {
    // Keep fonts as files so the CSP font-src 'self' policy allows them.
    assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        valid: path.resolve(__dirname, "s/valid/index.html"),
        tampered: path.resolve(__dirname, "s/tampered/index.html"),
        revoked: path.resolve(__dirname, "s/revoked/index.html"),
        rejected: path.resolve(__dirname, "s/rejected/index.html"),
      },
    },
  },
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
