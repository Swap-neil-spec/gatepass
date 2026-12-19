#!/usr/bin/env node
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { strictStdinStream } from "@gatepass/receipt/stdio";
import { openStore } from "@gatepass/store";
import { loadPolicy } from "./policy.js";
import { createGuard, mcpUpstream } from "./proxy.js";

const policyPath = argValue("--policy") ?? process.env.GATEPASS_POLICY;
const upstreamUrl = argValue("--upstream") ?? process.env.GATEPASS_UPSTREAM_URL;
if (!policyPath || !upstreamUrl) {
  console.error("gatepass-guard --policy policy.json --upstream http://127.0.0.1:9000/mcp");
  process.exit(2);
}

let policyText = "";
try {
  policyText = readFileSync(policyPath, "utf8");
} catch {
  console.error("The policy file could not be read. Guard will not start.");
  process.exit(1);
}

let policy;
try {
  policy = loadPolicy(policyText);
} catch (error) {
  const message = error instanceof Error ? error.message : "policy";
  console.error(`The policy was refused (${message}). Guard will not start.`);
  process.exit(1);
}

const token = process.env.GATEPASS_UPSTREAM_TOKEN;
const store = openStore(process.env.GATEPASS_STORE ?? "memory");
const guard = createGuard({
  policy,
  store,
  firmId: process.env.GATEPASS_FIRM_ID,
  agentId: process.env.GATEPASS_AGENT_ID,
  upstream: mcpUpstream((url, init) => {
    const headers = new Headers(init?.headers);
    if (token && !headers.has("authorization")) headers.set("authorization", `Bearer ${token}`);
    return fetch(url, { ...init, headers });
  }, upstreamUrl),
});

if (process.env.GATEPASS_TRANSPORT === "http") {
  const port = Number(process.env.GATEPASS_PORT ?? 8788);
  const host = process.env.GATEPASS_HOST ?? "127.0.0.1";
  const containerBind = process.env.GATEPASS_ALLOW_CONTAINER_BIND === "1" && (host === "0.0.0.0" || host === "::");
  if (!containerBind && host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    console.error("Refusing a non-loopback bind. Put Guard behind the gateway you already run.");
    process.exit(1);
  }
  const nodeHandler = toNodeHandler({ fetch: (request) => guard.fetch(request) });
  const http = createServer((req, res) => {
    if ((req.url ?? "").startsWith("/healthz")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ok" }));
      return;
    }
    if ((req.url ?? "").startsWith("/readyz")) {
      void guard.ready().then(
        () => {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ status: "ready", store: store.backend }));
        },
        () => {
          res.writeHead(503, { "content-type": "application/json" });
          res.end(JSON.stringify({ status: "store_unavailable" }));
        },
      );
      return;
    }
    void nodeHandler(req, res);
  });
  http.listen(port, host, () => {
    console.error(`gatepass guard listening on http://${host}:${port}/mcp`);
  });
} else {
  console.error("gatepass guard on stdio. Upstream calls use GATEPASS_UPSTREAM_TOKEN when it is set. Inbound client tokens are not forwarded.");
  await serveStdio(() => guard.server(), { transport: new StdioServerTransport(strictStdinStream()) });
}

function argValue(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : null;
}
