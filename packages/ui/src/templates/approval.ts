import { badge } from "../components/badge.js";
import { button } from "../components/button.js";
import { copyButton } from "../components/copy.js";
import { meter } from "../components/meter.js";
import { steps, type StepSpec } from "../components/steps.js";
import { dataTable } from "../components/table.js";
import { el } from "../dom.js";
import { icon } from "../icons.js";

export interface ApprovalRow {
  name: string;
  requested: string;
  policy: string;
  outside: boolean;
}

export interface ApprovalModel {
  kind: string;
  amount: string;
  currency: string;
  payee: string;
  account: string;
  tool: string;
  policy: string;
  sampleNote: string;
  callout: string | null;
  rows: ApprovalRow[];
  approvalCountLabel: string;
  steps: StepSpec[];
  budgetLabel: string;
  budgetNow: number;
  budgetMax: number;
  budgetOver: boolean;
  budgetSummary: string;
  footer: string;
}

export type Choice = "approve" | "deny";

export interface DecisionCopy {
  title: string;
  body: string;
  tone: "valid" | "tampered";
}

export function decisionResult(choice: Choice): DecisionCopy {
  if (choice === "approve") {
    return {
      title: "Approval recorded",
      body: "You approved this transfer. This page keeps the choice here and does not send it.",
      tone: "valid",
    };
  }
  return {
    title: "Denial recorded",
    body: "You denied this transfer. This page keeps the choice here and does not send it.",
    tone: "tampered",
  };
}

export function approvalMain(doc: Document, model: ApprovalModel): HTMLElement {
  const root = el(doc, "div", { class: "gp-stack" });
  root.append(sampleLine(doc, model.sampleNote));
  root.append(badge(doc, "held", model.kind));
  const heading = el(doc, "h1");
  heading.append(
    el(doc, "span", { class: "gp-amount" }, model.amount),
    el(doc, "span", { class: "gp-currency" }, model.currency),
    el(doc, "span", { class: "gp-payee" }, model.payee),
  );
  root.append(heading);

  const facts = el(doc, "dl", { class: "gp-facts" });
  facts.append(fact(doc, "Account", model.account, true), fact(doc, "Tool", model.tool, true), fact(doc, "Policy", model.policy, false));
  root.append(facts);

  if (model.callout) {
    root.append(
      el(doc, "p", { class: "gp-callout gp-callout-tampered" }, icon(doc, "alert"), el(doc, "span", {}, model.callout)),
    );
  }

  root.append(
    dataTable(doc, {
      caption: "Requested arguments compared with policy",
      columns: ["Argument", "Requested", "Policy", "Result"],
      rows: model.rows.map((row) => [row.name, row.requested, row.policy, row.outside ? "Outside policy" : "Matches"]),
      rowHeader: true,
      numeric: [1],
      rowClass: (index) => (model.rows[index]?.outside ? "is-outside" : undefined),
    }),
  );

  const approvals = el(doc, "section", { class: "gp-panel-card" });
  approvals.setAttribute("aria-label", "Approvals");
  approvals.append(
    el(doc, "p", { class: "gp-count" }, model.approvalCountLabel),
    steps(doc, model.steps, "Two-person approval"),
  );
  const budget = el(doc, "section", { class: "gp-panel-card" });
  budget.setAttribute("aria-label", "Budget");
  budget.append(
    meter(doc, {
      label: model.budgetLabel,
      summary: model.budgetSummary,
      now: model.budgetNow,
      max: model.budgetMax,
      over: model.budgetOver,
    }),
  );
  root.append(el(doc, "div", { class: "gp-split" }, approvals, budget));

  const actions = el(doc, "div", { class: "gp-actions gp-actions-bar", id: "decision-actions" });
  actions.append(
    button(doc, {
      label: "Approve",
      variant: "primary",
      type: "submit",
      name: "choice",
      value: "approve",
      shortcut: "A",
      keyshortcuts: "A",
    }),
    button(doc, {
      label: "Deny",
      variant: "danger",
      type: "submit",
      name: "choice",
      value: "deny",
      shortcut: "D",
      keyshortcuts: "D",
    }),
  );
  const result = el(doc, "div", { id: "decision-result", tabindex: "-1", hidden: "hidden" });
  const form = el(doc, "form", { id: "decision", method: "post", action: "#decision" }, actions, result);
  root.append(form);
  return root;
}

export function bindDecision(doc: Document): void {
  const form = doc.getElementById("decision");
  if (!form) return;
  const apply = (choice: Choice) => {
    const actions = doc.getElementById("decision-actions");
    const result = doc.getElementById("decision-result");
    if (!actions || !result) return;
    const copy = decisionResult(choice);
    actions.setAttribute("hidden", "");
    result.removeAttribute("hidden");
    result.className = `gp-state gp-state-${copy.tone}`;
    result.setAttribute("role", "status");
    result.replaceChildren();
    const title = doc.createElement("h2");
    title.tabIndex = -1;
    title.textContent = copy.title;
    const body = doc.createElement("p");
    body.textContent = copy.body;
    result.append(title, body);
    title.focus();
  };
  for (const node of form.querySelectorAll("button")) {
    node.addEventListener("click", (event) => {
      event.preventDefault();
      const value = node.getAttribute("value");
      apply(value === "deny" ? "deny" : "approve");
    });
  }
  doc.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as { tagName?: string } | null;
    const tag = target?.tagName ?? "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const key = event.key.toLowerCase();
    if (key !== "a" && key !== "d") return;
    const actions = doc.getElementById("decision-actions");
    if (!actions || actions.hasAttribute("hidden")) return;
    event.preventDefault();
    apply(key === "a" ? "approve" : "deny");
  });
}

function sampleLine(doc: Document, note: string): HTMLElement {
  return el(doc, "p", { class: "gp-sample" }, el(doc, "span", { class: "gp-sample-mark" }, "Synthetic sample"), note);
}

function fact(doc: Document, label: string, value: string, withCopy: boolean): HTMLElement {
  const valueNode = el(doc, "dd", { class: "gp-mono gp-hash" }, value);
  if (withCopy) valueNode.append(copyButton(doc, value, `Copy ${label.toLowerCase()}`));
  return el(doc, "div", { class: "gp-fact" }, el(doc, "dt", {}, label), valueNode);
}
