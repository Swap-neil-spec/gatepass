import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { etc, sign } from "@noble/ed25519";
import { sha256 } from "@noble/hashes/sha256";
import { sha512 } from "@noble/hashes/sha512";
import { demoPrivateKey, publicKeyHex } from "../../../packages/kit/src/index.ts";

etc.sha512Sync = (...messages: Uint8Array[]) => sha512(etc.concatBytes(...messages));

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function canonical(value: Json): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value).sort((a, b) => {
    const left = Array.from(a);
    const right = Array.from(b);
    const count = Math.min(left.length, right.length);
    for (let i = 0; i < count; i += 1) {
      const delta = (left[i]?.codePointAt(0) ?? 0) - (right[i]?.codePointAt(0) ?? 0);
      if (delta !== 0) return delta;
    }
    return left.length - right.length;
  });
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key] as Json)}`).join(",")}}`;
}

function sha256Hex(text: string): string {
  return Buffer.from(sha256(new TextEncoder().encode(text))).toString("hex");
}

function bundle(executedTemplate: string): string {
  const privateKey = demoPrivateKey("auditor");
  const publicKey = Buffer.from(publicKeyHex(privateKey), "hex").toString("base64url");
  const approvedArgs = { caseRef: "ACAT-1182", template: "pending_at_clearing" };
  const executedArgs = { caseRef: "ACAT-1182", template: executedTemplate };
  const record = {
    id: "dr_acat_1182",
    alg: "Ed25519",
    publicKey,
    issuedAt: "2026-10-28T18:02:14.000Z",
    approver: { id: "ops_j_rivera", label: "J. Rivera, Ops" },
    approved: { tool: "send_status", argsHash: sha256Hex(canonical(approvedArgs)) },
    executed: { tool: "send_status", argsHash: sha256Hex(canonical(executedArgs)) },
    materials: { approvedArgs, executedArgs },
  };
  const signature = Buffer.from(sign(new TextEncoder().encode(canonical(record)), privateKey)).toString("base64url");
  return `${JSON.stringify({ profile: "gatepass-decision-record", records: [{ ...record, signature }] }, null, 2)}\n`;
}

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "../public");
writeFileSync(join(publicDir, "receipt.json"), bundle("pending_at_clearing"));
writeFileSync(join(publicDir, "receipt-tampered.json"), bundle("settled_at_clearing"));
