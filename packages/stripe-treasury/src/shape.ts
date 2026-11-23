function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const TOOLS = ["outbound_transfer", "payout", "outbound_payment", "currency_conversion"] as const;
export type TreasuryTool = (typeof TOOLS)[number];

const ID = /^[A-Za-z0-9_]{4,80}$/;
const CURRENCY = /^[a-z]{3}$/;
const METHOD = new Set(["standard", "instant"]);

export interface NormalizedCall {
  tool: TreasuryTool;
  amount: number;
  currency: string;
  destination: string;
  request: Record<string, unknown>;
}

export function isTreasuryTool(value: string): value is TreasuryTool {
  return (TOOLS as readonly string[]).includes(value);
}

/**
 * Request bodies follow Stripe's public REST docs as read on 23 November 2026.
 * The Treasury-for-agents page names MCP tools (`transfer_money`, `send_money`,
 * `convert_currency`) and permissions, and does not publish their argument
 * schemas. These objects are the REST bodies, used here as illustrative
 * stand-ins for those tool arguments.
 *
 * - outbound_transfer: POST /v1/treasury/outbound_transfers (legacy v1).
 *   `destination_payment_method_data` is not accepted. The id form is required
 *   so the allowlist can be checked.
 * - payout: POST /v1/payouts. Stripe's `destination` is optional. This adapter
 *   requires it. That is a local rule.
 * - outbound_payment: POST /v2/money_management/outbound_payments
 *   (Stripe-Version 2026-01-28.preview). Vendor payment. `to.recipient` is the
 *   destination. `to.payout_method`, when present, must also be allowlisted.
 * - currency_conversion: POST /v2/money_management/currency_conversions
 *   (example dated Stripe-Version 2026-06-24.preview). The destination is
 *   `to.currency`. Stripe computes the bought amount. This adapter does not.
 */
export function parseRequest(tool: string, request: unknown): NormalizedCall {
  if (!isTreasuryTool(tool)) throw new Error("unknown_tool");
  if (!isPlainObject(request)) throw new Error("request_shape");
  if (tool === "outbound_transfer") return { tool, ...outboundTransfer(request) };
  if (tool === "payout") return { tool, ...payout(request) };
  if (tool === "outbound_payment") return { tool, ...outboundPayment(request) };
  return { tool, ...conversion(request) };
}

function outboundTransfer(request: Record<string, unknown>): Omit<NormalizedCall, "tool"> {
  only(request, ["amount", "currency", "financial_account", "destination_payment_method", "description", "statement_descriptor"]);
  const amount = minor(request.amount);
  const currency = currencyOf(request.currency);
  const destination = idOf(request.destination_payment_method, "destination_shape");
  idOf(request.financial_account, "financial_account");
  optionalText(request.description, 200);
  optionalText(request.statement_descriptor, 22);
  return { amount, currency, destination, request };
}

function payout(request: Record<string, unknown>): Omit<NormalizedCall, "tool"> {
  only(request, ["amount", "currency", "destination", "method"]);
  const amount = minor(request.amount);
  const currency = currencyOf(request.currency);
  const destination = idOf(request.destination, "destination_shape");
  if (request.method !== undefined && (typeof request.method !== "string" || !METHOD.has(request.method))) {
    throw new Error("request_shape");
  }
  return { amount, currency, destination, request };
}

function outboundPayment(request: Record<string, unknown>): Omit<NormalizedCall, "tool"> {
  only(request, ["amount", "from", "to", "description"]);
  if (!isPlainObject(request.amount) || !isPlainObject(request.from) || !isPlainObject(request.to)) {
    throw new Error("request_shape");
  }
  only(request.amount, ["value", "currency"]);
  only(request.from, ["financial_account", "currency"]);
  only(request.to, ["recipient", "payout_method", "currency"]);
  const amount = minor(request.amount.value);
  const currency = currencyOf(request.amount.currency);
  const fromCurrency = currencyOf(request.from.currency);
  if (fromCurrency !== currency) throw new Error("currency_drift");
  idOf(request.from.financial_account, "financial_account");
  const destination = idOf(request.to.recipient, "destination_shape");
  if (request.to.payout_method !== undefined) idOf(request.to.payout_method, "destination_shape");
  if (request.to.currency !== undefined && currencyOf(request.to.currency) !== currency) throw new Error("currency_drift");
  optionalText(request.description, 200);
  return { amount, currency, destination, request };
}

function conversion(request: Record<string, unknown>): Omit<NormalizedCall, "tool"> {
  only(request, ["financial_account", "from", "to"]);
  if (!isPlainObject(request.from) || !isPlainObject(request.to)) throw new Error("request_shape");
  only(request.from, ["amount"]);
  only(request.to, ["currency"]);
  if (!isPlainObject(request.from.amount)) throw new Error("request_shape");
  only(request.from.amount, ["value", "currency"]);
  const amount = minor(request.from.amount.value);
  const currency = currencyOf(request.from.amount.currency);
  const destination = currencyOf(request.to.currency);
  if (destination === currency) throw new Error("destination_shape");
  idOf(request.financial_account, "financial_account");
  return { amount, currency, destination, request };
}

function minor(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new Error("amount_shape");
  return value;
}

function currencyOf(value: unknown): string {
  if (typeof value !== "string" || !CURRENCY.test(value)) throw new Error("currency_shape");
  return value;
}

function idOf(value: unknown, code: string): string {
  if (typeof value !== "string" || !ID.test(value)) throw new Error(code);
  return value;
}

function optionalText(value: unknown, max: number): void {
  if (value === undefined) return;
  if (typeof value !== "string" || value.length < 1 || value.length > max) throw new Error("request_shape");
}

function only(value: Record<string, unknown>, allowed: string[]): void {
  const ok = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (!ok.has(key)) throw new Error("request_shape");
  }
}
