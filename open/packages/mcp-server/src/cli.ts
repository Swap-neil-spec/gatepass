#!/usr/bin/env node
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { publicKeyHex } from "@gatepass/receipt";
import { strictStdinStream } from "@gatepass/receipt/stdio";
import { createApp } from "./app.js";
import { configFromEnv } from "./config.js";

const config = configFromEnv();
const app = createApp(config);

if (config.transport === "http") {
  if (config.oauth !== "required") {
    console.error("oauth=off. Bind is loopback. Set GATEPASS_OAUTH=required before exposing this port.");
  }
  const port = await app.listen(config.port, config.host);
  console.error(`gatepass mcp listening on ${config.publicBase} port ${port}`);
  console.error(`signing_key=${publicKeyHex(config.signingKey)}`);
} else {
  const port = await app.listen(0, "127.0.0.1", "approval");
  config.publicBase = `http://127.0.0.1:${port}`;
  console.error(`approval_api=http://127.0.0.1:${port}`);
  console.error(`signing_key=${publicKeyHex(config.signingKey)}`);
  await serveStdio(() => app.createServer(), { transport: new StdioServerTransport(strictStdinStream()) });
}
