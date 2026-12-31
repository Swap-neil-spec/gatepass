import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.GATEPASS_APPROVE_BASE ?? "/",
  resolve: {
    alias: {
      "@gatepass/kit": path.resolve(__dirname, "../../packages/kit/src/index.ts"),
      "@gatepass/verifier": path.resolve(__dirname, "../../packages/verifier/src/index.ts"),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4177,
    strictPort: true,
  },
  build: {
    // Keep fonts as files so the CSP font-src 'self' policy allows them.
    assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
  },
  preview: {
    host: "127.0.0.1",
    port: 4177,
    strictPort: true,
  },
});
