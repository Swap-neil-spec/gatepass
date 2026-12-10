import { formatMoney, formatPlain, formatUtc } from "../format.js";
import type { ApprovalModel } from "./approval.js";
import type { EvidenceModel } from "./evidence.js";

const currency = "GBP";
const request = 1840;
const policyCap = 1500;
const budgetRemaining = 1750;
const budgetTotal = 5000;

export const sampleApproval: ApprovalModel = {
  kind: "Waiting for your approval",
  amount: formatMoney(request, currency),
  currency,
  payee: "Northwind Supplies Ltd",
  account: "GB00EXAMP1E00000000000000",
  tool: "bank.wire",
  policy: "treasury-wire v1",
  sampleNote: "This request was not sent to a bank.",
  callout: `Outside policy. bank.wire is not an allowed tool, the amount is above ${formatMoney(policyCap, currency)}, and it is ${formatMoney(request - budgetRemaining, currency)} over the remaining budget.`,
  rows: [
    { name: "Amount", requested: formatMoney(request, currency), policy: `At most ${formatMoney(policyCap, currency)}`, outside: true },
    { name: "Payee", requested: "Northwind Supplies Ltd", policy: "Listed payees", outside: false },
    { name: "Account", requested: "GB00EXAMP1E00000000000000", policy: "Must match a listed account", outside: false },
    { name: "Tool", requested: "bank.wire", policy: "bank.transfer", outside: true },
    { name: "Reference", requested: "Invoice 18372", policy: "Free text", outside: false },
  ],
  approvalCountLabel: "1 of 2 approvals",
  steps: [
    { state: "done", title: "A. Shah", detail: `Recorded ${formatUtc("2026-11-16T09:14:00Z")}` },
    { state: "waiting", title: "Second approval", detail: "Waiting for a second person" },
  ],
  budgetLabel: "Budget remaining",
  budgetNow: budgetRemaining,
  budgetMax: budgetTotal,
  budgetOver: request > budgetRemaining,
  budgetSummary: `${formatMoney(budgetRemaining, currency)} remaining of ${formatMoney(budgetTotal, currency)}. This request is ${formatMoney(request - budgetRemaining, currency)} over the remaining budget.`,
  footer: "The decision stays on this page. Nothing is sent.",
};

export const sampleEvidence: EvidenceModel = {
  intro: "Four decision records, in the same verdict order used on the gates page.",
  generatedAt: formatUtc("2026-11-16T18:00:00Z"),
  sampleNote: "Assembled for review. Not a live export.",
  footer: "Synthetic sample. Hashes below are sample identifiers, not live signatures.",
  records: [
    {
      id: "rec-tampered",
      title: "payment.transfer",
      verdict: "tampered",
      verdictLabel: "Tampered",
      format: "Keel permit",
      actor: "R. Okonkwo",
      tool: "bank.transfer",
      amount: formatPlain(40, "USD"),
      hash: "sample-hash-tampered-694b74a2",
      checkedAt: formatUtc("2026-06-01T00:00:00Z"),
      summary: "The binding hash does not match the request. Treat the record as altered.",
    },
    {
      id: "rec-widened",
      title: "payment.transfer",
      verdict: "widened",
      verdictLabel: "Widened beyond mandate",
      format: "Keel permit",
      actor: "R. Okonkwo",
      tool: "bank.wire",
      amount: formatPlain(40, "USD"),
      hash: "sample-hash-widened-9b12930d",
      checkedAt: formatUtc("2026-06-01T00:00:00Z"),
      summary: "The child permit adds bank.wire, which the parent mandate does not allow.",
    },
    {
      id: "rec-revoked",
      title: "payment.transfer",
      verdict: "revoked",
      verdictLabel: "Revoked",
      format: "Keel permit",
      actor: "R. Okonkwo",
      tool: "bank.transfer",
      amount: formatPlain(100, "USD"),
      hash: "sample-hash-revoked-c9006b4e",
      checkedAt: formatUtc("2026-06-01T00:00:00Z"),
      summary: "The parent permit was revoked, so the child is revoked with it.",
    },
    {
      id: "rec-valid",
      title: "payment.transfer",
      verdict: "valid",
      verdictLabel: "Valid",
      format: "HAPS",
      actor: "urn:haps:subject:9f2c1e7a",
      tool: "payment.transfer",
      amount: formatPlain(250, "GBP"),
      hash: "sample-hash-valid-7by-bil",
      checkedAt: formatUtc("2026-01-09T00:01:00Z"),
      summary: "The consent record matches its signature, audience, and expiry.",
    },
  ],
};
