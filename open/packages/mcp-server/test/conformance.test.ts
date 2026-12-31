import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/client/stdio";
import { createSoftwarePasskey } from "@gatepass/kit";
import { verifyDecision } from "@gatepass/receipt";
import { createApp } from "../src/app.js";
import { ApprovalStore } from "../src/store.js";
import type { ServerConfig } from "../src/config.js";
import { fromB64url } from "../src/passkey.js";

const action = {
  firmId: "sample-bd",
  agentId: "agent-desk",
  permitId: "permit-wire",
  tool: "send_wire",
  args: { amount: "250.00", currency: "USD", payee: "Synthetic Vendor" },
  caseRef: "WIRE-4401",
  approverLabel: "J. Rivera",
};

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return {
    transport: "http",
    host: "127.0.0.1",
    port: 8787,
    publicBase: "http://127.0.0.1:8787",
    resourceUrl: "http://127.0.0.1:8787/mcp",
    oauth: "off",
    issuer: "http://127.0.0.1:8787",
    oauthPublicKeyPem: null,
    approverUrl: "http://localhost:4174",
    stateSecret: "0123456789abcdef0123456789abcdef",
    signingKey: new Uint8Array(32).fill(7),
    approvalWindowMs: 5_000,
    newRequestLimit: 30,
    namespaceId: "gatepass",
    profileId: "mcp-approval",
    playbookId: "mcp-exact",
    playbookVersion: "2026-12-11",
    policyId: "mcp-exact",
    policyVersion: "2026-12-11",
    ...overrides,
  };
}

async function connect(app: ReturnType<typeof createApp>, onElicit: (url: string) => Promise<"accept" | "decline" | "cancel">) {
  const client = new Client(
    { name: "gatepass-conformance", version: "0.1.0" },
    {
      versionNegotiation: { mode: { pin: "2026-07-28" } },
      capabilities: { elicitation: { url: {} } },
    },
  );
  client.setRequestHandler("elicitation/create", async (request) => {
    const params = request.params as { mode?: string; url?: string; message?: string };
    assert.equal(params.mode, "url");
    assert.equal(typeof params.url, "string");
    const parsed = new URL(params.url ?? "http://localhost");
    assert.equal(parsed.searchParams.has("token"), false);
    assert.equal(new URLSearchParams(parsed.hash.slice(1)).has("token"), true);
    const actionName = await onElicit(params.url ?? "");
    return { action: actionName };
  });
  const transport = new StreamableHTTPClientTransport(new URL(app.config.resourceUrl), {
    fetch: (url, init) => app.fetch(new Request(url, init)),
  });
  await client.connect(transport);
  return client;
}

async function approveAt(app: ReturnType<typeof createApp>, url: string, decision: "approve" | "deny", approverId = "approver-ops") {
  const page = new URL(url);
  const fragment = new URLSearchParams(page.hash.slice(1));
  const id = fragment.get("id");
  const token = fragment.get("token");
  const callback = fragment.get("callback");
  assert.ok(id && token && callback);
  const detail = await app.fetch(new Request(`${callback}?token=${encodeURIComponent(token)}`));
  assert.equal(detail.status, 200);
  const body = (await detail.json()) as { nonce: string; tool: string; args: Record<string, unknown>; firmId: string; agentId: string; permitId: string };
  const nonce = fromB64url(body.nonce);
  assert.ok(nonce);
  const passkey = createSoftwarePasskey(approverId);
  const assertion = passkey.assertExactAction(
    { firmId: body.firmId, agentId: body.agentId, permitId: body.permitId, tool: body.tool, args: body.args },
    nonce,
  );
  const posted = await app.fetch(
    new Request(callback, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token,
        decision,
        approverId,
        approverLabel: "J. Rivera",
        assertion: {
          credentialId: assertion.credentialId,
          authenticatorData: assertion.authenticatorData,
          clientDataJSON: assertion.clientDataJSON,
          signature: assertion.signature,
          publicKey: passkey.registration.publicKey,
        },
      }),
    }),
  );
  assert.equal(posted.status, 200, await posted.clone().text());
  return { token, callback, id };
}

test("duplicate keys on the approval HTTP body are refused", async () => {
  const app = createApp(config());
  const body = '{"token":"abc","token":"def","decision":"approve","approverId":"approver-ops","approverLabel":"J. Rivera","assertion":{}}';
  const response = await app.fetch(new Request("http://127.0.0.1:8787/v1/approvals/apr_test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  }));
  assert.equal(response.status, 400);
  const parsed = (await response.json()) as { error: string };
  assert.equal(parsed.error, "duplicate_key");
});

test("duplicate keys on an MCP approval request are refused", async () => {
  const app = createApp(config());
  const body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"request_approval","arguments":{"firmId":"sample-bd","agentId":"agent-desk","permitId":"permit-wire","tool":"send_wire","args":{"amount":"1","amount":"2"},"caseRef":"WIRE-4401","idempotencyKey":"idem-dup","approverLabel":"J. Rivera"}}}';
  const response = await app.fetch(new Request("http://127.0.0.1:8787/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body,
  }));
  assert.equal(response.status, 400);
  const parsed = (await response.json()) as { error: string };
  assert.equal(parsed.error, "duplicate_key");
});

test("an HMAC round id can be spent only once", () => {
  const store = new ApprovalStore(config());
  assert.equal(store.consumeRound("st_abcdef12"), true);
  assert.equal(store.consumeRound("st_abcdef12"), false);
  assert.equal(store.consumeRound("short"), false);
});

test("tools publish titles and read or destructive hints", async () => {
  const app = createApp(config());
  const client = await connect(app, async () => "cancel");
  const listed = await client.listTools();
  const byName = new Map(listed.tools.map((tool) => [tool.name, tool]));
  assert.deepEqual([...byName.keys()].sort(), ["get_approval_status", "request_approval", "verify_receipt"]);
  assert.equal(byName.get("request_approval")?.annotations?.readOnlyHint, false);
  assert.equal(byName.get("request_approval")?.annotations?.destructiveHint, false);
  assert.equal(byName.get("request_approval")?.title, "Request approval");
  assert.equal(byName.get("get_approval_status")?.annotations?.readOnlyHint, true);
  assert.equal(byName.get("verify_receipt")?.annotations?.readOnlyHint, true);
  await client.close();
});

test("URL mode round trip completes with a Valid receipt", async () => {
  const app = createApp(config());
  const client = await connect(app, async (url) => {
    await approveAt(app, url, "approve");
    return "accept";
  });
  const result = await client.callTool({
    name: "request_approval",
    arguments: { ...action, idempotencyKey: "idem-wire-4401", args: { payee: "Synthetic Vendor", currency: "USD", amount: "250.00" } },
  });
  assert.equal(result.isError ?? false, false);
  const body = result.structuredContent as { status: string; verdict: string; receipt: unknown; actionHash: string };
  assert.equal(body.status, "approved");
  assert.equal(body.verdict, "Valid");
  assert.equal(verifyDecision(body.receipt, { args: action.args }).status, "Valid");
  const again = await client.callTool({
    name: "request_approval",
    arguments: { ...action, idempotencyKey: "idem-wire-4401" },
  });
  const repeated = again.structuredContent as { id: string; receipt: { id: string } };
  assert.equal(repeated.receipt.id, (body.receipt as { id: string }).id);
  const status = await client.callTool({ name: "get_approval_status", arguments: { idempotencyKey: "idem-wire-4401" } });
  assert.equal((status.structuredContent as { status: string }).status, "approved");
  const checked = await client.callTool({ name: "verify_receipt", arguments: { receipt: body.receipt, args: action.args } });
  assert.equal((checked.structuredContent as { status: string }).status, "Valid");
  const tampered = await client.callTool({
    name: "verify_receipt",
    arguments: { receipt: body.receipt, args: { ...action.args, amount: "250.01" } },
  });
  assert.equal((tampered.structuredContent as { status: string }).status, "Tampered");
  await client.close();
});

test("decline, denial, drift, replay, and timeout stay distinct", async () => {
  const app = createApp(config({ approvalWindowMs: 400 }));
  const declining = await connect(app, async () => "decline");
  const declined = await declining.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-decline" } });
  assert.equal(declined.isError, true);
  assert.equal((declined.structuredContent as { status: string }).status, "denied");
  await declining.close();

  const denying = await connect(app, async (url) => {
    await approveAt(app, url, "deny");
    return "accept";
  });
  const denial = await denying.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-deny" } });
  assert.equal((denial.structuredContent as { status: string; verdict: string }).status, "denied");
  assert.equal((denial.structuredContent as { verdict: string }).verdict, "Valid");
  await denying.close();

  const drifting = await connect(app, async () => "cancel");
  await drifting.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-drift" } });
  const drift = await drifting.callTool({
    name: "request_approval",
    arguments: { ...action, args: { ...action.args, amount: "250.01" }, idempotencyKey: "idem-drift" },
  });
  assert.equal((drift.structuredContent as { status: string }).status, "drift");
  await drifting.close();

  const timing = await connect(app, async () => "accept");
  const timed = await timing.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-timeout" } });
  assert.equal((timed.structuredContent as { status: string }).status, "timeout");
  await timing.close();

  const app2 = createApp(config());
  let replay: { token: string; callback: string } | null = null;
  const replaying = await connect(app2, async (url) => {
    replay = await approveAt(app2, url, "approve");
    return "accept";
  });
  await replaying.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-replay" } });
  assert.ok(replay);
  const second = await app2.fetch(
    new Request(replay.callback, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: replay.token, decision: "approve", approverId: "approver-ops", approverLabel: "J. Rivera", assertion: {} }),
    }),
  );
  assert.equal(second.status, 409);
  await replaying.close();
});

test("the same party is Rejected and a revoked payload is Revoked", async () => {
  const app = createApp(config());
  const client = await connect(app, async (url) => {
    await approveAt(app, url, "approve", "agent-desk");
    return "accept";
  });
  const rejected = await client.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-same" } });
  const rejectedBody = rejected.structuredContent as { status: string; verdict: string; receipt: { payloadHash: string } };
  assert.equal(rejectedBody.status, "rejected");
  assert.equal(rejectedBody.verdict, "Rejected");
  await client.close();

  const holder = createApp(config());
  const signer = await connect(holder, async (url) => {
    await approveAt(holder, url, "approve");
    return "accept";
  });
  const approved = await signer.callTool({ name: "request_approval", arguments: { ...action, idempotencyKey: "idem-revoke" } });
  const receipt = (approved.structuredContent as { receipt: { payloadHash: string } }).receipt;
  holder.store.revoke(receipt.payloadHash);
  const revoked = await signer.callTool({ name: "verify_receipt", arguments: { receipt, args: action.args } });
  assert.equal((revoked.structuredContent as { status: string }).status, "Revoked");
  await signer.close();
});

test("a bearer token must name this resource", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const app = createApp(config({ oauth: "required", oauthPublicKeyPem: pem, issuer: "http://127.0.0.1:8787" }));
  const metadata = await app.fetch(new Request("http://127.0.0.1:8787/.well-known/oauth-protected-resource/mcp"));
  assert.equal(metadata.status, 200);
  const document = (await metadata.json()) as { resource: string; authorization_servers: string[] };
  assert.equal(document.resource, "http://127.0.0.1:8787/mcp");
  assert.equal(document.authorization_servers[0], "http://127.0.0.1:8787");

  const wrong = await app.fetch(new Request("http://127.0.0.1:8787/mcp", { headers: { authorization: `Bearer ${jwt(privateKey, "http://127.0.0.1:8787", "https://other.example/mcp")}` } }));
  assert.equal(wrong.status, 401);
  assert.match(wrong.headers.get("www-authenticate") ?? "", /resource_metadata/);

  const client = new Client(
    { name: "gatepass-oauth", version: "0.1.0" },
    { versionNegotiation: { mode: { pin: "2026-07-28" } }, capabilities: { elicitation: { url: {} } } },
  );
  client.setRequestHandler("elicitation/create", async () => ({ action: "cancel" as const }));
  const transport = new StreamableHTTPClientTransport(new URL(app.config.resourceUrl), {
    authProvider: { token: async () => jwt(privateKey, "http://127.0.0.1:8787", app.config.resourceUrl) },
    fetch: (url, init) => app.fetch(new Request(url, init)),
  });
  await client.connect(transport);
  const listed = await client.listTools();
  assert.equal(listed.tools.length, 3);
  await client.close();
});

test("stdio serves the same three tools", async () => {
  const client = new Client({ name: "gatepass-stdio", version: "0.1.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", "src/cli.ts"],
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: {
      ...getDefaultEnvironment(),
      GATEPASS_TRANSPORT: "stdio",
      GATEPASS_STATE_SECRET: "0123456789abcdef0123456789abcdef",
      GATEPASS_SIGNING_KEY: "ab".repeat(32),
    },
    stderr: "pipe",
  });
  await client.connect(transport);
  const listed = await client.listTools();
  assert.deepEqual(listed.tools.map((tool) => tool.name).sort(), ["get_approval_status", "request_approval", "verify_receipt"]);
  await client.close();
});

function jwt(privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"], issuer: string, audience: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "EdDSA", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      iss: issuer,
      aud: audience,
      sub: "agent-desk",
      client_id: "agent-desk",
      scope: "gatepass:approve",
      exp: Math.floor(Date.now() / 1000) + 600,
    }),
  ).toString("base64url");
  const signature = sign(null, Buffer.from(`${header}.${body}`), privateKey);
  return `${header}.${body}.${Buffer.from(signature).toString("base64url")}`;
}
