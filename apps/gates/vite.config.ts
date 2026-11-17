import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

const appRoot = fileURLToPath(new URL(".", import.meta.url));

function resolvePolyfillsFromApp(): Plugin {
  return {
    name: "resolve-polyfills-from-app",
    enforce: "pre",
    async resolveId(source, importer, options) {
      if (!importer || importer.startsWith(appRoot)) return null;
      if (!source.startsWith("vite-plugin-node-polyfills/") && source !== "buffer") return null;
      const resolved = await this.resolve(source, fileURLToPath(new URL("./index.html", import.meta.url)), {
        skipSelf: true,
        ...options,
      });
      return resolved;
    },
  };
}

export default defineConfig({
  plugins: [
    resolvePolyfillsFromApp(),
    nodePolyfills({
      include: ["buffer", "crypto", "stream", "vm", "process", "util", "events"],
      globals: { Buffer: true, process: true },
    }),
  ],
  server: {
    host: "127.0.0.1",
    port: 4173,
    fs: { allow: ["../.."] },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        approval: fileURLToPath(new URL("./approval.html", import.meta.url)),
        evidence: fileURLToPath(new URL("./evidence.html", import.meta.url)),
      },
    },
  },
});
