import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isLoopbackOrigin } from "@gatepass/kit";
import { approvalHtml, approvalScript } from "./approval-page.js";

const MAX_BODY = 64 * 1024;
const SECRET = /^[0-9a-f]{64}$/;

export interface ApprovalApi {
  list(secret: string): { items: unknown[]; passkeyOnly: boolean; approvers?: { id: string; label: string }[] } | null;
  passkeyIds(secret: string): string[] | null;
  submit(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
  enroll(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
  preview(secret: string, body: Record<string, unknown>): { ok: boolean; message: string };
}

export interface ApprovalServer {
  ready: Promise<void>;
  origin(): string | null;
  close(): void;
}

export function startApprovalServer(api: ApprovalApi): ApprovalServer {
  let port = 0;
  const server = createServer((req, res) => {
    void handle(req, res, api, () => port).catch(() => {
      json(res, 500, { ok: false, message: "The approval page could not finish that step." });
    });
  });
  const ready = new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address && typeof address !== "string") port = address.port;
      server.unref();
      resolve();
    });
  });
  return {
    ready,
    origin() {
      return port > 0 ? `http://localhost:${port}` : null;
    },
    close() {
      server.close();
    },
  };
}

async function handle(req: IncomingMessage, res: ServerResponse, api: ApprovalApi, port: () => number): Promise<void> {
  const current = port();
  if (!hostOk(req.headers.host, current)) {
    json(res, 404, { ok: false, message: "This approval link is not valid." });
    return;
  }
  const url = new URL(req.url ?? "/", `http://localhost:${current}`);
  if (req.method === "GET" && url.pathname === "/approval.js") {
    text(res, 200, "text/javascript; charset=utf-8", approvalScript());
    return;
  }
  const match = /^\/s\/([0-9a-f]{64})(\/pending|\/passkeys|\/enroll|\/decision|\/mandate)?$/.exec(url.pathname);
  if (!match || !SECRET.test(match[1] ?? "")) {
    json(res, 404, { ok: false, message: "This approval link is not valid." });
    return;
  }
  const secret = match[1] ?? "";
  const tail = match[2] ?? "";
  if (req.method === "GET" && tail === "") {
    text(res, 200, "text/html; charset=utf-8", approvalHtml());
    return;
  }
  if (req.method === "GET" && tail === "/pending") {
    const pending = api.list(secret);
    if (!pending) {
      json(res, 404, { ok: false, message: "This approval link is not valid." });
      return;
    }
    json(res, 200, { ok: true, items: pending.items, passkeyOnly: pending.passkeyOnly, approvers: pending.approvers ?? [] });
    return;
  }
  if (req.method === "GET" && tail === "/passkeys") {
    const ids = api.passkeyIds(secret);
    if (!ids) {
      json(res, 404, { ok: false, message: "This approval link is not valid." });
      return;
    }
    json(res, 200, { ok: true, ids });
    return;
  }
  if (req.method !== "POST" || (tail !== "/enroll" && tail !== "/decision" && tail !== "/mandate")) {
    json(res, 404, { ok: false, message: "This approval link is not valid." });
    return;
  }
  const origin = req.headers.origin;
  const allowed = [`http://localhost:${current}`, `http://127.0.0.1:${current}`];
  if (typeof origin !== "string" || !allowed.includes(origin) || !isLoopbackOrigin(origin)) {
    json(res, 403, { ok: false, message: "That page cannot approve this call." });
    return;
  }
  const body = await readJson(req);
  if (!body) {
    json(res, 400, { ok: false, message: "The approval page sent a body that could not be read." });
    return;
  }
  const result = tail === "/enroll" ? api.enroll(secret, body) : tail === "/mandate" ? api.preview(secret, body) : api.submit(secret, body);
  json(res, result.ok ? 200 : 400, result);
}

function hostOk(host: string | undefined, port: number): boolean {
  return host === `localhost:${port}` || host === `127.0.0.1:${port}`;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  text(res, status, "application/json; charset=utf-8", JSON.stringify(body));
}

function text(res: ServerResponse, status: number, type: string, body: string): void {
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";
  res.writeHead(status, {
    "content-type": type,
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": csp,
  });
  res.end(body);
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        resolve(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
        resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null);
      } catch {
        resolve(null);
      }
    });
    req.on("error", () => resolve(null));
  });
}
