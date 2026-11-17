import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

function inlineIndexCss(): Plugin {
  return {
    name: "inline-index-css",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const html = bundle["index.html"];
      if (!html || html.type !== "asset") return;
      let text = typeof html.source === "string" ? html.source : new TextDecoder().decode(html.source);
      text = text.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (full, href: string) => {
        const fileName = href.replace(/^\.\//, "").replace(/^\//, "");
        const asset = bundle[fileName];
        if (!asset || asset.type !== "asset") return full;
        const css = typeof asset.source === "string" ? asset.source : new TextDecoder().decode(asset.source);
        return `<style>${css}</style>`;
      });
      html.source = text;
    },
  };
}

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
    inlineIndexCss(),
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
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter((dep) => !dep.includes("check") && !dep.includes("library"));
      },
    },
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        approval: fileURLToPath(new URL("./approval.html", import.meta.url)),
        evidence: fileURLToPath(new URL("./evidence.html", import.meta.url)),
      },
    },
  },
});
