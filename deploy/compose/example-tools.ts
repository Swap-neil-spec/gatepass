import { createServer } from "node:http";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import * as z from "zod";

const mcp = createMcpHandler(() => {
  const server = new McpServer({ name: "gatepass-tools", version: "0.1.0" });
  server.registerTool(
    "get_balance",
    {
      title: "Get balance",
      inputSchema: z.object({ account: z.string() }),
      annotations: { title: "Get balance", readOnlyHint: true, destructiveHint: false },
    },
    async ({ account }) => ({
      content: [{ type: "text" as const, text: `balance ${account} 0` }],
    }),
  );
  server.registerTool(
    "send_wire",
    {
      title: "Send wire",
      inputSchema: z.object({ amount: z.string(), currency: z.string() }),
      annotations: { title: "Send wire", readOnlyHint: false, destructiveHint: true },
    },
    async ({ amount, currency }) => ({
      content: [{ type: "text" as const, text: `held locally ${amount} ${currency}` }],
    }),
  );
  return server;
});

const nodeHandler = toNodeHandler({ fetch: (request) => mcp.fetch(request) });
const port = Number(process.env.PORT ?? 9000);
const host = process.env.HOST ?? "0.0.0.0";

createServer((req, res) => {
  if ((req.url ?? "").startsWith("/healthz")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ status: "ok" }));
    return;
  }
  void nodeHandler(req, res);
}).listen(port, host, () => {
  process.stderr.write(`tool server listening on http://${host}:${port}/mcp\n`);
});
