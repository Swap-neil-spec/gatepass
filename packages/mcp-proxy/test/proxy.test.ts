import assert from "node:assert/strict";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { verifyDecisionRecord } from "@gatepass/kit";
import { payloadFromHash } from "../../../apps/verify/src/share.ts";
import { decide, openGate } from "./support.ts";
import { encodeFrame, takeFrame } from "../src/frames.ts";
import { handleClientMessage, spawnMcpProcess, type McpTransport } from "../src/proxy.ts";
import { parseLaunch, runCli } from "../src/cli.ts";
import { configText } from "../src/snippet.ts";

const NOW = "2026-11-09T15:00:00.000Z";
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

test("tools/list marks a risky tool, approve forwards once, mismatch and deny do not", async () => {
  const seen: Record<string, unknown>[] = [];
  const transport: McpTransport = {
    error: null,
    stopped: Promise.resolve(),
    close() {},
    request(message) {
      const method = message.method;
      const id = message.id ?? null;
      if (method === "tools/list") {
        return Promise.resolve({
          jsonrpc: "2.0",
          id,
          result: {
            tools: [
              {
                name: "issue_refund",
                description: "Sample refund.",
                inputSchema: { type: "object", properties: { amount: { type: "string" } }, additionalProperties: false },
              },
            ],
          },
        });
      }
      if (method === "tools/call") {
        const params = message.params as { arguments?: Record<string, unknown> };
        seen.push(params.arguments ?? {});
        return Promise.resolve({
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: "Sample server ran." }], isError: false },
        });
      }
      return Promise.resolve({ jsonrpc: "2.0", id, result: {} });
    },
  };
  const gate = openGate();
  const listed = await handleClientMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" }, gate, transport, () => NOW);
  const tools = (listed?.result as { tools: Array<{ description: string; inputSchema: { properties: Record<string, unknown> } }> }).tools;
  assert.match(tools[0]?.description ?? "", /exact arguments/);
  assert.equal(tools[0]?.inputSchema.properties.gatepassDecision, undefined);

  const args = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
  const waiting = await handleClientMessage(
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "issue_refund", arguments: args } },
    gate,
    transport,
    () => NOW,
    () => {},
  );
  assert.equal(seen.length, 0);
  assert.equal((waiting?.result as { isError: boolean }).isError, true);
  const text = ((waiting?.result as { content: Array<{ text: string }> }).content[0]?.text) ?? "";
  assert.doesNotMatch(text, /sha256:[0-9a-f]{64}/);
  assert.doesNotMatch(text, /localhost/);
  assert.equal(text.includes(gate.sessionSecret()), false);

  const copied = await handleClientMessage(
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "issue_refund",
        arguments: { ...args, gatepassDecision: "approve", gatepassActionHash: "sha256:" + "ab".repeat(32), gatepassNonce: "cd".repeat(16) },
      },
    },
    gate,
    transport,
    () => NOW,
    () => {},
  );
  assert.equal(seen.length, 0);
  assert.match(((copied?.result as { content: Array<{ text: string }> }).content[0]?.text) ?? "", /does not travel/);

  decide(gate, "issue_refund", args, "approve");
  const mismatch = await handleClientMessage(
    {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "issue_refund", arguments: { ...args, amount: "99.00" } },
    },
    gate,
    transport,
    () => NOW,
    () => {},
  );
  assert.equal(seen.length, 0);
  assert.match(((mismatch?.result as { content: Array<{ text: string }> }).content[0]?.text) ?? "", /does not match/);

  const approved = await handleClientMessage(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "issue_refund", arguments: args },
    },
    gate,
    transport,
    () => NOW,
    () => {},
  );
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0], args);
  assert.equal(Object.keys(seen[0] ?? {}).some((key) => key.startsWith("gatepass")), false);

  const replay = await handleClientMessage(
    {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "issue_refund", arguments: args },
    },
    gate,
    transport,
    () => NOW,
    () => {},
  );
  assert.equal(seen.length, 1);
  assert.match(((replay?.result as { content: Array<{ text: string }> }).content[0]?.text) ?? "", /already used/);
  const body = ((approved?.result as { content: Array<{ text: string }> }).content.map((item) => item.text).join("\n")) ?? "";
  assert.match(body, /Sample server ran/);
  assert.match(body, /https:\/\/verify\.usegatepass\.com\/#gp=/);
  assert.equal(body.includes("\u2014"), false);
  assert.doesNotMatch(body, /\bdemo\b/i);
});

test("a missing upstream command fails clearly", async () => {
  const transport = spawnMcpProcess("gatepass-missing-command-xyz", []);
  const started = Date.now();
  while (!transport.error && Date.now() - started < 2000) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.ok(transport.error);
  await assert.rejects(() => transport.request({ jsonrpc: "2.0", id: 1, method: "initialize" }));
  transport.close();
});

test("duplicate keys in a frame are refused", () => {
  const line = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"send_wire","arguments":{"amount":"1","amount":"2"}}}\n';
  assert.throws(() => takeFrame(Buffer.from(line)), /Duplicate JSON keys/);
});

test("content-length frames and newline frames both parse", () => {
  const payload = { jsonrpc: "2.0", id: 1, method: "ping" };
  const body = JSON.stringify(payload);
  const framed = Buffer.from(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  const fromHeader = takeFrame(framed);
  assert.deepEqual(fromHeader?.message, payload);
  const fromLine = takeFrame(Buffer.from(encodeFrame(payload)));
  assert.deepEqual(fromLine?.message, payload);
});

test("config and usage are explicit, and hold refuses a bad file", async () => {
  assert.equal(parseLaunch([]).mode, "quickstart");
  assert.equal(parseLaunch(["--help"]).mode, "help");
  assert.equal((parseLaunch(["--help"]) as { ok: boolean }).ok, true);
  assert.equal((parseLaunch(["no-such"]) as { error?: string }).error?.includes("Next: npx gatepass-mcp --help"), true);
  assert.equal(parseLaunch(["config"]).mode, "config");
  assert.equal(parseLaunch(["--", "node", "server.js"]).mode, "proxy");
  const replaced = parseLaunch(["--risky", "send_wire", "--", "node", "server.js"]);
  assert.equal(replaced.mode, "proxy");
  if (replaced.mode === "proxy") assert.deepEqual(replaced.risky, ["send_wire"]);

  const text = configText();
  assert.match(text, /gatepass-mcp/);
  assert.doesNotMatch(text, /@gatepass\/mcp-proxy/);
  assert.match(text, /not published/);
  assert.match(text, /claude_desktop_config\.json/);
  assert.match(text, /\.cursor\/mcp\.json/);
  assert.match(text, /\.vscode\/mcp\.json/);
  assert.match(text, /\.mcp\.json/);
  assert.equal(text.includes("\u2014"), false);
  assert.doesNotMatch(text, /\bdemo\b/i);

  assert.equal(await runCli(["--help"]), 0);
  assert.equal(await runCli(["no-such"]), 2);
  assert.equal(await runCli(["hold", join(ROOT, "no-such-record.json")]), 1);

  const dir = mkdtempSync(join(tmpdir(), "gatepass-hold-"));
  const chunks: string[] = [];
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    return true;
  }) as typeof process.stdout.write;
  try {
    const proxy = openGate();
    const refund = { orderRef: "ORD-1001", amount: "1.00", currency: "USD" };
    proxy.review({ tool: "issue_refund", args: refund, now: NOW });
    decide(proxy, "issue_refund", refund, "approve");
    const approved = proxy.review({ tool: "issue_refund", args: refund, now: NOW });
    const file = join(dir, "record.json");
    writeFileSync(file, JSON.stringify(approved.record));
    assert.equal(await runCli(["hold", file]), 0);
    const printed = JSON.parse(chunks.join("")) as unknown;
    assert.equal(verifyDecisionRecord(printed).ok, true);
    assert.equal(verifyDecisionRecord(printed).record?.revokeStatus, "revoked");
    assert.equal(verifyDecisionRecord(JSON.parse(readFileSync(file, "utf8"))).record?.revokeStatus, "active");
  } finally {
    process.stdout.write = original;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the proxy wraps the sample server over stdio", async () => {
  const child: ChildProcessWithoutNullStreams = spawn(
    process.execPath,
    ["--import", "tsx", "src/cli.ts", "--", process.execPath, "--import", "tsx", "src/sample-server.ts"],
    { cwd: ROOT, stdio: ["pipe", "pipe", "pipe"] },
  );
  let out: Buffer = Buffer.alloc(0);
  let err = "";
  const queued: unknown[] = [];
  const pending: Array<(message: unknown) => void> = [];
  const pump = () => {
    for (;;) {
      const next = takeFrame(out);
      if (!next) break;
      out = next.rest;
      if (next.message === null) continue;
      const resolve = pending.shift();
      if (resolve) resolve(next.message);
      else queued.push(next.message);
    }
  };
  child.stdout.on("data", (chunk: Buffer) => {
    out = Buffer.concat([out, chunk]);
    pump();
  });
  child.stderr.on("data", (chunk: Buffer) => {
    err += chunk.toString("utf8");
  });

  function ask(message: Record<string, unknown>): Promise<Record<string, unknown>> {
    child.stdin.write(encodeFrame(message));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for the proxy\n${err}`)), 10000);
      const deliver = (value: unknown) => {
        clearTimeout(timer);
        resolve(value as Record<string, unknown>);
      };
      const existing = queued.shift();
      if (existing) deliver(existing);
      else pending.push(deliver);
    });
  }

  try {
    const init = await ask({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    assert.equal((init.result as { serverInfo: { name: string } }).serverInfo.name, "sample-money");
    const args = { orderRef: "ORD-1001", amount: "12.50", currency: "USD" };
    const waiting = await ask({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "issue_refund", arguments: args } });
    const waitText = textOf(waiting);
    assert.match(waitText, /was not run/);
    assert.doesNotMatch(waitText, /Sample refund/);
    assert.doesNotMatch(waitText, /sha256:[0-9a-f]{64}/);
    assert.doesNotMatch(waitText, /localhost/);
    const link = await waitForLink(() => err);
    assert.equal(waitText.includes(new URL(link).pathname.split("/")[2] ?? "missing"), false);
    await approveAt(link);
    const approved = await ask({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "issue_refund", arguments: args } });
    const approvedText = textOf(approved);
    assert.match(approvedText, /Sample refund/);
    assert.match(approvedText, /Nothing was sent/);
    assert.match(approvedText, /https:\/\/verify\.usegatepass\.com\/#gp=/);
    assert.match(err, /Verify: https:\/\/verify\.usegatepass\.com\/#gp=/);
    const url = /https:\/\/verify\.usegatepass\.com\/#gp=[A-Za-z0-9_-]+/.exec(approvedText)?.[0] ?? "";
    const payload = payloadFromHash(new URL(url).hash);
    assert.equal(verifyDecisionRecord(JSON.parse(payload ?? "null")).ok, true);
  } finally {
    child.stdin.end();
    child.kill();
    if (child.exitCode === null && child.signalCode === null) {
      await Promise.race([once(child, "exit"), new Promise((resolve) => setTimeout(resolve, 500))]);
    }
  }
});

async function waitForLink(read: () => string): Promise<string> {
  const started = Date.now();
  while (Date.now() - started < 3000) {
    const found = /Approve here: (http:\/\/localhost:\d+\/s\/[0-9a-f]{64})/.exec(read());
    if (found?.[1]) return found[1];
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`approval link was not printed\n${read()}`);
}

async function approveAt(link: string): Promise<void> {
  const origin = new URL(link).origin;
  const pending = await fetch(`${link}/pending`, { headers: { accept: "application/json" } });
  const body = (await pending.json()) as { items?: Array<{ id: string; nonce: string }> };
  const item = body.items?.[0];
  assert.ok(item);
  const decision = await fetch(`${link}/decision`, {
    method: "POST",
    headers: { origin, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ id: item.id, nonce: item.nonce, decision: "approve", method: "ed25519" }),
  });
  assert.equal(decision.ok, true, await decision.text());
}

function textOf(message: Record<string, unknown>): string {
  const result = message.result as { content?: Array<{ text?: string }> } | undefined;
  return (result?.content ?? []).map((item) => item.text ?? "").join("\n");
}
