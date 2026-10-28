import { readFileSync } from "node:fs";
import { demoPrivateKey } from "../src/keys.js";
import { issuePermit } from "../src/permit.js";
import type { ActionCall, Permit, Policy } from "../src/types.js";

export const NOW = "2026-10-28T18:02:14.000Z";
export const ISSUED_AT = "2026-10-28T14:00:00.000Z";
export const EXPIRES_AT = "2026-11-03T22:00:00.000Z";

export function loadPolicy(name: "tier.json" | "default.json" = "tier.json"): unknown {
  return JSON.parse(readFileSync(new URL(`../policy/${name}`, import.meta.url), "utf8")) as unknown;
}

export function shift(iso: string, ms: number): string {
  return new Date(Date.parse(iso) + ms).toISOString();
}

export function drafterPermit(policy: Policy, tools?: string[]): Permit {
  return issuePermit(
    {
      id: "pm_acat_status",
      firmId: "firm_demo_bd",
      agentId: "drafter-02",
      taskClass: "acat_status",
      tools: tools ?? ["read_case", "draft_status", "send_status", "send_client_message", "close_transfer"],
      issuedAt: ISSUED_AT,
      expiresAt: EXPIRES_AT,
      privateKey: demoPrivateKey("firm"),
    },
    policy,
  );
}

export function call(tool: string, args: Record<string, unknown>, permitId = "pm_acat_status"): ActionCall {
  return {
    firmId: "firm_demo_bd",
    firmLabel: "Demo BD (synthetic)",
    agentId: "drafter-02",
    agentRole: "drafter",
    agentVersion: "v1.4",
    permitId,
    tool,
    args,
  };
}
