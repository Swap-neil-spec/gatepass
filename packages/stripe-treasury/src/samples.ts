import type { TreasuryCall } from "./treasury.js";

export const NOW = "2026-11-23T16:00:00.000Z";

export const outboundTransfer: TreasuryCall = {
  tool: "outbound_transfer",
  caseRef: "TRSY-OT-1",
  request: {
    amount: 5000,
    currency: "usd",
    financial_account: "fa_treasury_fixture",
    destination_payment_method: "pm_treasury_vendor",
    description: "vendor top up",
  },
};

export const payout: TreasuryCall = {
  tool: "payout",
  caseRef: "TRSY-PO-1",
  request: {
    amount: 2500,
    currency: "usd",
    destination: "ba_treasury_own",
    method: "standard",
  },
};

export const outboundPayment: TreasuryCall = {
  tool: "outbound_payment",
  caseRef: "TRSY-OP-1",
  request: {
    amount: { value: 1800, currency: "usd" },
    from: { financial_account: "fa_treasury_fixture", currency: "usd" },
    to: { recipient: "acct_vendor_recipient", payout_method: "usba_vendor_method", currency: "usd" },
    description: "vendor payment",
  },
};

export const currencyConversion: TreasuryCall = {
  tool: "currency_conversion",
  caseRef: "TRSY-FX-1",
  request: {
    financial_account: "fa_treasury_fixture",
    from: { amount: { value: 2500, currency: "usd" } },
    to: { currency: "eur" },
  },
};

export const calls = [outboundTransfer, payout, outboundPayment, currencyConversion];
