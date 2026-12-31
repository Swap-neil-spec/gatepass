import { clipText } from "./email.js";

/** Products the waitlist will store. Anything else is saved as gatepass. */
export const PRODUCT_ALLOWLIST = ["gatepass", "guard"] as const;

export type Product = (typeof PRODUCT_ALLOWLIST)[number];

export type ActionsPerDay = "under_10" | "10_100" | "100_1000" | "over_1000";

const ACTIONS: Array<[ActionsPerDay, string[]]> = [
  ["under_10", ["under_10", "under 10"]],
  ["10_100", ["10_100", "10 to 100", "10-100"]],
  ["100_1000", ["100_1000", "100 to 1,000", "100 to 1000", "100-1000"]],
  ["over_1000", ["over_1000", "more than 1,000", "more than 1000"]],
];

export function normalizeProduct(value: unknown): Product {
  if (typeof value !== "string") return "gatepass";
  const text = value.trim().toLowerCase();
  if ((PRODUCT_ALLOWLIST as readonly string[]).includes(text)) return text as Product;
  return "gatepass";
}

export function normalizeAgentStack(value: unknown): string | null {
  return clipText(value, 80);
}

export function normalizeActionsPerDay(value: unknown): ActionsPerDay | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase().replace(/\s+/g, " ");
  for (const [id, aliases] of ACTIONS) {
    if (aliases.includes(text)) return id;
  }
  return null;
}

export function waitlistSlot(email: string, product: Product): string {
  return `${product}:${email}`;
}
