import { actionHash, type ExactAction } from "@gatepass/kit";

export type ActionKind = "wire" | "ACATS" | "payee change";

export interface PendingApproval {
  id: string;
  actionType: ActionKind;
  amountLabel: string;
  payee: string;
  agentId: string;
  agentRole: string;
  expiresAt: string;
  tool: string;
  caseRef: string;
  args: Record<string, unknown>;
  plain: string;
}

export const FIRM_ID = "firm_synthetic_bd";
export const FIRM_LABEL = "Synthetic Demo BD";
export const PERMIT_ISSUED = "2026-01-01T00:00:00.000Z";
export const PERMIT_EXPIRES = "2027-12-31T22:00:00.000Z";

export const PENDING: readonly PendingApproval[] = [
  {
    id: "wire-4401",
    actionType: "wire",
    amountLabel: "$250.00",
    payee: "Synthetic Vendor",
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    expiresAt: "2026-12-17T22:00:00.000Z",
    tool: "submit_vendor_payment",
    caseRef: "PAY-4401",
    args: { caseRef: "PAY-4401", amount: "250.00", currency: "usd", destination: "acct_synthetic_vendor" },
    plain: "Send a wire of $250.00 to Synthetic Vendor.",
  },
  {
    id: "acats-4402",
    actionType: "ACATS",
    amountLabel: "100 SYNTH",
    payee: "Synthetic Receiving BD",
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    expiresAt: "2026-12-17T22:00:00.000Z",
    tool: "enter_order",
    caseRef: "ACA-4402",
    args: { caseRef: "ACA-4402", symbol: "SYNTH", side: "buy", quantity: "100", destination: "acct_synthetic_receiving" },
    plain: "Move 100 SYNTH to Synthetic Receiving BD as an ACATS transfer.",
  },
  {
    id: "payee-4408",
    actionType: "payee change",
    amountLabel: "New payee",
    payee: "Synthetic Treasury",
    agentId: "pay_clerk_01",
    agentRole: "clerk",
    expiresAt: "2026-12-17T22:00:00.000Z",
    tool: "update_account_instruction",
    caseRef: "INS-4408",
    args: { caseRef: "INS-4408", instruction: "payee", payee: "Synthetic Treasury", account: "acct_synthetic_client" },
    plain: "Change the payee on acct_synthetic_client to Synthetic Treasury.",
  },
];

export const POLICY_LINE = "restricted-synthetic-v1. A person must approve these exact arguments. Nothing is sent.";

export type DeskDecision = "approve" | "deny";

export function pendingById(id: string): PendingApproval | null {
  return PENDING.find((item) => item.id === id) ?? null;
}

export function waitingItems(done: Readonly<Record<string, DeskDecision | undefined>>): PendingApproval[] {
  return PENDING.filter((item) => done[item.id] !== "approve" && done[item.id] !== "deny");
}

export function approvalIdFromHash(hash: string): string | null {
  const body = hash.startsWith("#") ? hash.slice(1) : hash;
  const id = new URLSearchParams(body).get("approval");
  if (!id || !pendingById(id)) return null;
  return id;
}

export function exactAction(item: PendingApproval): ExactAction {
  return {
    firmId: FIRM_ID,
    agentId: item.agentId,
    permitId: `pm_${item.agentId}`,
    tool: item.tool,
    args: item.args,
  };
}

export function shortActionHash(item: PendingApproval): string {
  const hash = actionHash(exactAction(item));
  const hex = hash.startsWith("sha256:") ? hash.slice("sha256:".length) : hash;
  return hex.slice(0, 12);
}

export function formatExpiry(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = date.getUTCDate();
  const month = months[date.getUTCMonth()] ?? "";
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${date.getUTCFullYear()}, ${hours}:${minutes} UTC`;
}

export function withArgs(item: PendingApproval, args: Record<string, unknown>): PendingApproval {
  return { ...item, args };
}
