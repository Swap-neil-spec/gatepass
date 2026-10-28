import { sha256 } from "@noble/hashes/sha256";
import { publicKeyHex, utf8 } from "./crypto.js";

// Public fixture seeds. Anyone can rebuild these keys. They are not a firm
// secret, and they must not be reused outside this synthetic demo.
const SEED_PREFIX = "gatepass synthetic demo key v1";

export type DemoRole = "firm" | "approver" | "auditor";

export function demoPrivateKey(role: DemoRole): Uint8Array {
  return sha256(utf8(`${SEED_PREFIX}:${role}`));
}

export function demoPublicKey(role: DemoRole): string {
  return publicKeyHex(demoPrivateKey(role));
}

export const DEMO_FIRM_PUBLIC_KEY = demoPublicKey("firm");
export const DEMO_APPROVER_PUBLIC_KEY = demoPublicKey("approver");
export const DEMO_AUDITOR_PUBLIC_KEY = demoPublicKey("auditor");

export const DEMO_APPROVER_ID = "ops_j_rivera";
export const DEMO_APPROVER_LABEL = "J. Rivera, Ops";

export function demoApproverKeys(): Record<string, string> {
  return { [DEMO_APPROVER_ID]: DEMO_APPROVER_PUBLIC_KEY };
}
