import { createServer as createHttpServer } from "node:http";
import { McpServer, createMcpHandler, getOAuthProtectedResourceMetadataUrl, oauthMetadataResponse, requireBearerAuth, type OAuthTokenVerifier } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { parseJsonStrict, publicKeyHex, readStrictJsonRequest } from "@gatepass/receipt";
import { openStore, type StateStore } from "@gatepass/store";
import type { ServerConfig } from "./config.js";
import { authorizationServerMetadata, publicKeyFromPem, verifyAccessToken } from "./oauth.js";
import { toB64url, type PostedAssertion } from "./passkey.js";
import { ApprovalStore } from "./store.js";
import { createCodec, registerTools } from "./tools.js";

export interface GatePassApp {
  config: ServerConfig;
  store: ApprovalStore;
  publicKey: string;
  fetch: (request: Request) => Promise<Response>;
  createServer: () => McpServer;
  listen: (port: number, host: string, surface?: "full" | "approval") => Promise<number>;
}

export function createApp(config: ServerConfig, state: StateStore = openStore(process.env.GATEPASS_STORE ?? "memory")): GatePassApp {
  const store = new ApprovalStore(config, state);
  const codec = createCodec(config);
  const publicKey = publicKeyHex(config.signingKey);
  const metadata = config.oauth === "required"
    ? {
        oauthMetadata: authorizationServerMetadata(config.issuer),
        resourceServerUrl: new URL(config.resourceUrl),
        scopesSupported: ["gatepass:approve"],
        resourceName: "GatePass",
        dangerouslyAllowInsecureIssuerUrl: config.issuer.startsWith("http://127.0.0.1") || config.issuer.startsWith("http://localhost"),
      }
    : null;
  const verifier: OAuthTokenVerifier | null = config.oauth === "required" && config.oauthPublicKeyPem
    ? {
        verifyAccessToken(token: string) {
          return Promise.resolve(verifyAccessToken(token, { publicKey: publicKeyFromPem(config.oauthPublicKeyPem as string), issuer: config.issuer }));
        },
      }
    : null;
  const gate = verifier
    ? requireBearerAuth({
        verifier,
        requiredScopes: ["gatepass:approve"],
        expectedResource: new URL(config.resourceUrl),
        resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(new URL(config.resourceUrl)),
      })
    : null;
  const mcp = createMcpHandler((ctx) => {
    const server = new McpServer(
      { name: "gatepass", version: "0.1.0" },
      {
        instructions: "GatePass asks a person to approve the exact tool call with a passkey. request_approval pauses for that approval and returns a Decision Record. get_approval_status reads one request. verify_receipt returns Valid, Tampered, Revoked, or Rejected.",
        requestState: { verify: codec.verify },
      },
    );
    registerTools(server, store, config, codec);
    void ctx;
    return server;
  });

  async function fetch(request: Request): Promise<Response> {
    if (metadata) {
      const discovered = oauthMetadataResponse(request, metadata);
      if (discovered) return discovered;
    }
    const url = new URL(request.url);
    if (url.pathname === "/healthz") {
      return Response.json({ status: "ok" });
    }
    if (url.pathname === "/readyz") {
      try {
        await state.ping();
        return Response.json({ status: "ready", store: state.backend });
      } catch {
        return Response.json({ status: "store_unavailable" }, { status: 503 });
      }
    }
    const approval = url.pathname.match(/^\/v1\/approvals\/([A-Za-z0-9_-]{4,80})$/);
    if (approval?.[1]) return approvalResponse(request, store, approval[1]);
    if (url.pathname !== "/mcp") return Response.json({ error: "not_found" }, { status: 404 });
    const checked = await readStrictJsonRequest(request);
    if (checked.error) return checked.error;
    request = checked.request;
    if (gate) {
      const auth = await gate(request);
      if (auth instanceof Response) return auth;
      return mcp.fetch(request, { authInfo: auth });
    }
    return mcp.fetch(request);
  }

  return {
    config,
    store,
    publicKey,
    fetch,
    createServer: () => {
      const server = new McpServer(
        { name: "gatepass", version: "0.1.0" },
        {
          instructions: "GatePass asks a person to approve the exact tool call with a passkey.",
          requestState: { verify: codec.verify },
        },
      );
      registerTools(server, store, config, codec);
      return server;
    },
    listen(port, host, surface = "full") {
      const nodeHandler = toNodeHandler({
        fetch: (request) => {
          if (surface === "approval" && new URL(request.url).pathname === "/mcp") {
            return Promise.resolve(Response.json({ error: "not_found" }, { status: 404 }));
          }
          return fetch(request);
        },
      });
      return new Promise((resolve, reject) => {
        const http = createHttpServer((req, res) => {
          void nodeHandler(req, res).catch((error: unknown) => {
            const message = error instanceof Error ? error.message : "request failed";
            if (!res.headersSent) {
              res.writeHead(500, { "content-type": "application/json" });
              res.end(JSON.stringify({ error: message }));
            }
          });
        });
        http.on("error", reject);
        http.listen(port, host, () => {
          const address = http.address();
          resolve(typeof address === "object" && address ? address.port : port);
        });
      });
    },
  };
}

async function approvalResponse(request: Request, store: ApprovalStore, id: string): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "GET") {
    const token = url.searchParams.get("token") ?? "";
    const row = store.readForApprover(id, token);
    if (!row) return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json({
      id: row.id,
      firmId: row.action.firmId,
      agentId: row.action.agentId,
      permitId: row.action.permitId,
      tool: row.action.tool,
      args: row.action.args,
      caseRef: row.caseRef,
      actionHash: row.actionHash,
      nonce: toB64url(row.nonce),
      expiresAt: new Date(row.expiresAt).toISOString(),
      status: row.status,
    });
  }
  if (request.method !== "POST") return Response.json({ error: "method" }, { status: 405 });
  let body: {
    token?: unknown;
    decision?: unknown;
    approverId?: unknown;
    approverLabel?: unknown;
    assertion?: PostedAssertion;
  };
  try {
    body = parseJsonStrict(await request.text()) as typeof body;
  } catch (error) {
    const duplicate = error instanceof Error && error.message === "duplicate_key";
    return Response.json({ error: duplicate ? "duplicate_key" : "json" }, { status: 400 });
  }
  if (typeof body.token !== "string" || (body.decision !== "approve" && body.decision !== "deny")) {
    return Response.json({ error: "body" }, { status: 400 });
  }
  if (typeof body.approverId !== "string" || typeof body.approverLabel !== "string" || !body.assertion) {
    return Response.json({ error: "body" }, { status: 400 });
  }
  const result = store.complete({
    id,
    token: body.token,
    decision: body.decision,
    approverId: body.approverId,
    approverLabel: body.approverLabel,
    assertion: body.assertion,
  });
  if (!result.ok) {
    const status = result.error === "not_found" || result.error === "token" ? 404 : result.error === "replay" ? 409 : 400;
    return Response.json({ error: result.error }, { status });
  }
  return Response.json({
    status: result.request.status,
    verdict: result.request.verdict,
    receipt: result.request.record,
  });
}
