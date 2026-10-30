import {
  issueDecisionRecord,
  issuePermit,
  issueReceipt,
  parsePolicy,
  publicKeyHex,
  verifyDecisionRecord,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import defaultPolicy from "../../../packages/kit/policy/default.json";
import { shareUrl } from "../../verify/src/share.js";

const policy = parsePolicy(defaultPolicy);

export const BROWSER_FIRM_ID = "firm_browser";
export const BROWSER_FIRM_LABEL = "Browser test";
export const BROWSER_NAMESPACE = "ns_browser";

export type BrowserTool = "read_case" | "draft_status";

export interface MintInput {
  caseRef: string;
  tool: BrowserTool;
  note?: string;
  now?: Date;
  privateKey?: Uint8Array;
}

export interface MintResult {
  record: DecisionRecordDoc;
  publicKey: string;
  privateKey: Uint8Array;
}

export function mintBrowserRecord(input: MintInput): MintResult {
  const caseRef = input.caseRef.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,32}$/.test(caseRef)) throw new Error("case_ref");
  const note = (input.note ?? "").trim();
  if (note.length > 80 || (note && !/^[A-Za-z0-9 .(),'_:/-]+$/.test(note))) throw new Error("note");
  if (input.tool !== "read_case" && input.tool !== "draft_status") throw new Error("tool");
  const privateKey = input.privateKey ?? randomKey();
  if (privateKey.length !== 32) throw new Error("key");
  const now = input.now ?? new Date();
  const at = now.toISOString();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at)) throw new Error("clock");
  const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const agentId = "browser_agent";
  const agentRole = input.tool === "read_case" ? "reader" : "drafter";
  const permit = issuePermit(
    {
      id: opaque("pm_"),
      firmId: BROWSER_FIRM_ID,
      agentId,
      taskClass: "browser_test",
      tools: [input.tool],
      issuedAt: at,
      expiresAt: expires,
      privateKey,
    },
    policy,
  );
  const args: Record<string, unknown> = note ? { caseRef, note } : { caseRef };
  const receipt = issueReceipt({
    id: opaque("gp_rc_"),
    policy,
    action: {
      firmId: BROWSER_FIRM_ID,
      firmLabel: BROWSER_FIRM_LABEL,
      agentId,
      agentRole,
      agentVersion: "v1.0",
      permitId: permit.id,
      tool: input.tool,
      args,
    },
    permit,
    now: at,
    result: "recorded",
    prevHash: null,
    synthetic: true,
    caseRef,
    auditorPrivateKey: privateKey,
  });
  const record = issueDecisionRecord({
    id: opaque("dr_"),
    receipt,
    namespaceId: BROWSER_NAMESPACE,
    profileId: "gp_ns_browser",
    playbookId: "pb_browser",
    playbookVersion: "2026-10-30",
    policyId: policy.id,
    policyVersion: policy.version,
    prevHash: null,
    auditorPrivateKey: privateKey,
  });
  const check = verifyDecisionRecord(record);
  if (!check.ok || !check.record) throw new Error(check.errors.join(",") || "invalid");
  return { record: check.record, publicKey: publicKeyHex(privateKey), privateKey };
}

export function browserShareUrl(record: DecisionRecordDoc, verifyOrigin: string): string {
  const origin = verifyOrigin.replace(/\/$/, "");
  return shareUrl(origin, "/", JSON.stringify(record));
}

function randomKey(): Uint8Array {
  const key = new Uint8Array(32);
  crypto.getRandomValues(key);
  return key;
}

function opaque(prefix: string): string {
  return `${prefix}${hex(randomBytes(8))}`;
}

function randomBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytes;
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
