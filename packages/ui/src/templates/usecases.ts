import { badge } from "../components/badge.js";
import { button } from "../components/button.js";
import { codeView } from "../components/code-view.js";
import { copyButton } from "../components/copy.js";
import { el } from "../dom.js";
import { checkCallPolicy } from "../policy-check.js";

export const INSTALL_LINE =
  "node gatepass-verify/bin/gatepass-verify.js fixtures/haps/valid.json --now 2026-01-09T00:01:00Z";

export interface UseCase {
  id: string;
  title: string;
  who: string;
  summary: string;
  steps: readonly [string, string, string];
  policy: Record<string, unknown>;
  heldTitle: string;
  heldAmount: string;
  heldDetail: string;
  auditorLine: string;
}

const version = "2026-11-17";

function policy(id: string, tools: Record<string, Record<string, string>>, budget: { id: string; tools: string[]; currency: string; maxCount: number; maxSum: string } | null, multiCurrency: string): Record<string, unknown> {
  return {
    id,
    version,
    destructiveHold: true,
    thresholds: {
      currency: { USD: "0.00", GBP: "0.00" },
      tools,
    },
    budgets: budget
      ? [{ ...budget, windowSeconds: 86400 }]
      : [],
    multi: [{ currency: multiCurrency, atOrAbove: "10000.00", required: 2, pool: 2 }],
  };
}

export const useCases: readonly UseCase[] = [
  {
    id: "payments",
    title: "Payments and refunds",
    who: "For people who ship software that moves customer money.",
    summary: "Refunds under 25.00 USD can stand. Anything larger waits for a person. 10,000.00 USD needs two people.",
    steps: [
      "Copy the policy file and keep it next to the service that sends refunds.",
      "A refund above the standing amount stops and shows Waiting for your approval.",
      "After a decision, the evidence report names the payee, the amount, and who approved.",
    ],
    policy: policy(
      "payments-refunds",
      { issue_refund: { USD: "25.00" }, stripe_api_write: { USD: "0.00" } },
      { id: "refunds_day", tools: ["issue_refund", "stripe_api_write"], currency: "USD", maxCount: 25, maxSum: "500.00" },
      "USD",
    ),
    heldTitle: "Refund to Northwind Supplies Ltd",
    heldAmount: "£184.00",
    heldDetail: "The standing amount is 25.00 USD. This refund is above it, so it waits.",
    auditorLine: "Refund, 184.00 GBP, Waiting for your approval, then Approved by A. Shah.",
  },
  {
    id: "treasury",
    title: "Treasury and payouts",
    who: "For teams that send wires and payouts from a company account.",
    summary: "A payout never stands on its own. The day's payouts share a 5,000.00 GBP budget. Large wires need two people.",
    steps: [
      "Copy the policy file. It names send_wire and create_transfer.",
      "Each payout shows the payee, the account, and the budget left before you approve.",
      "The evidence report lists every payout, including the ones a second person had to sign.",
    ],
    policy: policy(
      "treasury-payouts",
      { send_wire: { GBP: "0.00" }, create_transfer: { GBP: "0.00" } },
      { id: "payouts_day", tools: ["send_wire", "create_transfer"], currency: "GBP", maxCount: 40, maxSum: "5000.00" },
      "GBP",
    ),
    heldTitle: "Wire to Northwind Supplies Ltd",
    heldAmount: "£1,840.00",
    heldDetail: "No wire stands without a person. This one is also over the remaining budget.",
    auditorLine: "Wire, 1,840.00 GBP, outside the 5,000.00 GBP daily budget, two approvals required above 10,000.00 GBP.",
  },
  {
    id: "destructive",
    title: "Destructive infrastructure",
    who: "For people who can delete a database or ship a production change.",
    summary: "Deleting and production deploys wait. A read does not. destructiveHold stays on.",
    steps: [
      "Copy the policy file. drop_table and delete_repo are listed with a 0.00 standing amount.",
      "A delete stops on Waiting for your approval. A read stays open.",
      "The evidence report shows the exact command that was held and whether it was denied.",
    ],
    policy: policy(
      "destructive-infra",
      { drop_table: { USD: "0.00" }, delete_repo: { USD: "0.00" } },
      null,
      "USD",
    ),
    heldTitle: "Delete production database orders",
    heldAmount: "1 database",
    heldDetail: "This would remove production data. It waits even though no money moves.",
    auditorLine: "drop_table on orders, held, then Denied. The record quotes the database name.",
  },
  {
    id: "exports",
    title: "Customer data exports",
    who: "For people who can download customer records or other personal data.",
    summary: "An export of customer records waits. The standing amount is 0.00 so a priced export never leaves on its own.",
    steps: [
      "Copy the policy file. export_customers is the tool that waits.",
      "The held screen shows whose data, which fields, and where the file would go.",
      "The evidence report is what you hand an auditor: who exported what, and who allowed it.",
    ],
    policy: policy(
      "customer-exports",
      { export_customers: { USD: "0.00" } },
      { id: "exports_day", tools: ["export_customers"], currency: "USD", maxCount: 5, maxSum: "1.00" },
      "USD",
    ),
    heldTitle: "Export of customer records",
    heldAmount: "1,240 people",
    heldDetail: "Names, email addresses, and account numbers. The file would leave the system.",
    auditorLine: "export_customers, 1,240 people, fields name email account, Approved by A. Shah.",
  },
  {
    id: "code",
    title: "Code and repository writes",
    who: "For people wiring tools that write files or push branches.",
    summary: "Writing a file or pushing a branch waits when the policy says so. A delete inside the repository still waits because destructiveHold is on.",
    steps: [
      "Copy the policy file. write_file and push_branch are the tools that wait.",
      "The held screen shows the repository, the path, and the diff against the allowed paths.",
      "The evidence report keeps the path and the decision so a later review can quote it.",
    ],
    policy: policy(
      "code-writes",
      { write_file: { USD: "0.00" }, push_branch: { USD: "0.00" } },
      null,
      "USD",
    ),
    heldTitle: "Push to the production branch",
    heldAmount: "1 branch",
    heldDetail: "The change would land on the production branch. It waits for a person.",
    auditorLine: "push_branch to production, held, then Approved. The record names the branch.",
  },
];

export function useCaseById(id: string): UseCase {
  return useCases.find((item) => item.id === id) ?? useCases[0]!;
}

export function policyErrors(): string[] {
  return useCases.flatMap((item) => checkCallPolicy(item.policy).map((error) => `${item.id}: ${error}`));
}

export function installRow(doc: Document): HTMLElement {
  return el(
    doc,
    "div",
    { class: "gp-install" },
    el(doc, "p", { class: "gp-eyebrow" }, "Check a sample from the repository"),
    el(doc, "p", { class: "gp-hint" }, "Run this in a checkout of the repository. It checks a synthetic sample and prints the verdict."),
    el(doc, "div", { class: "gp-install-line" }, el(doc, "code", { class: "gp-mono" }, INSTALL_LINE), copyButton(doc, INSTALL_LINE, "Copy command")),
  );
}

export function startSection(doc: Document): HTMLElement {
  const list = el(doc, "div", { class: "gp-usecase-list" });
  for (const item of useCases) {
    list.append(
      el(
        doc,
        "a",
        { class: "gp-usecase-link", href: `#use/${item.id}` },
        el(doc, "span", { class: "gp-usecase-title" }, item.title),
        el(doc, "span", { class: "gp-hint" }, item.who),
      ),
    );
  }
  return el(
    doc,
    "section",
    { class: "gp-stack", "aria-labelledby": "start-heading" },
    el(doc, "h2", { id: "start-heading" }, "What should wait for a person?"),
    el(doc, "p", { class: "gp-hint" }, "Pick the work you need to hold. Each path has a policy file, a held approval, and the line an auditor would read. The button above checks a synthetic sample first, so you can see a verdict before you choose."),
    list,
    installRow(doc),
    el(doc, "details", { class: "gp-code" },
      el(doc, "summary", {}, "What the verdict words mean"),
      el(doc, "div", { class: "gp-glossary" },
        el(doc, "p", {}, "Valid means the record checks out."),
        el(doc, "p", {}, "Widened beyond mandate means it asks for more than it was allowed."),
        el(doc, "p", {}, "Revoked means it was withdrawn."),
        el(doc, "p", {}, "Tampered means it was changed after it was signed."),
        el(doc, "p", {}, "Waiting for your approval means a person still has to decide."),
        el(doc, "p", {}, "Denied means a person said no."),
      ),
    ),
  );
}

export function useCaseSection(doc: Document, item: UseCase, onCheck: () => void): HTMLElement {
  const steps = el(doc, "ol", { class: "gp-setup" });
  item.steps.forEach((step, index) => {
    steps.append(el(doc, "li", {}, el(doc, "span", { class: "gp-num" }, `${index + 1}`), el(doc, "span", {}, step)));
  });
  const policyText = JSON.stringify(item.policy, null, 2);
  return el(
    doc,
    "section",
    { class: "gp-stack", "aria-labelledby": "usecase-heading" },
    el(doc, "p", { class: "gp-sample" }, el(doc, "span", { class: "gp-sample-mark" }, "Synthetic sample"), "This path uses sample names and amounts. Nothing is sent."),
    el(doc, "p", { class: "gp-eyebrow" }, item.who),
    el(doc, "h2", { id: "usecase-heading" }, item.title),
    el(doc, "p", { class: "gp-lede" }, item.summary),
    steps,
    button(doc, { label: "Check the sample record", variant: "primary" }, onCheck),
    codeView(doc, { id: `policy-${item.id}`, summary: "Show the policy file", code: policyText }),
    el(doc, "div", { class: "gp-row" }, copyButton(doc, policyText, "Copy policy file")),
    el(
      doc,
      "article",
      { class: "gp-card" },
      el(doc, "div", { class: "gp-card-top" },
        el(doc, "div", {}, el(doc, "p", { class: "gp-eyebrow" }, "What a held approval looks like"), el(doc, "h3", {}, item.heldTitle)),
        badge(doc, "held", "Waiting for your approval"),
      ),
      el(doc, "p", { class: "gp-amount" }, item.heldAmount),
      el(doc, "p", { class: "gp-hint" }, item.heldDetail),
      el(doc, "p", {}, el(doc, "a", { href: "./approval.html" }, "Open the approval page")),
    ),
    el(
      doc,
      "article",
      { class: "gp-card" },
      el(doc, "p", { class: "gp-eyebrow" }, "What the evidence report shows"),
      el(doc, "p", {}, item.auditorLine),
      el(doc, "p", {}, el(doc, "a", { href: "./evidence.html" }, "Open the evidence report")),
    ),
  );
}
