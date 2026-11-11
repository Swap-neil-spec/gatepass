import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonical } from "@gatepass/kit";
import { createProxyGate, type ProxyGate, type ProxyGateOptions } from "../src/gate.ts";

const FIXED = "2026-11-09T15:00:00.000Z";

export function openGate(options: ProxyGateOptions = {}): ProxyGate {
  const keyDir = options.keyDir ?? mkdtempSync(join(tmpdir(), "gatepass-key-"));
  return createProxyGate({ openBrowser: false, listen: false, keyDir, clock: () => FIXED, ...options });
}

export function decide(
  gate: ProxyGate,
  tool: string,
  args: Record<string, unknown>,
  decision: "approve" | "deny",
  method: "ed25519" | "sample" | "webauthn" = "ed25519",
): void {
  const secret = gate.sessionSecret();
  const item = gate.listPending(secret)?.find((row) => row.tool === tool && canonical(row.clean) === canonical(args));
  if (!item) throw new Error(`no open call for ${tool}`);
  const submitted = gate.submit(secret, { id: item.id, nonce: item.nonce, decision, method });
  if (!submitted.ok) throw new Error(submitted.message);
}
