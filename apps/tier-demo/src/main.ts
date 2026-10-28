import tierPolicy from "../../../packages/kit/policy/tier.json";
import { canonical, digest, type Receipt, type Revocation } from "@gatepass/kit";
import { QUEUE, type QueueCase } from "./cases.js";
import { renderSummary, runEval } from "./eval-core.js";
import { auditCsv, auditJson, revokeDrafter, reviewAction, type AuditEntry, type ReviewResult } from "./runner.js";

interface LogRow {
  audit: AuditEntry;
  receipt: Receipt;
}

const state: {
  selected: string;
  confirmed: boolean;
  revoked: boolean;
  revocations: Revocation[];
  log: LogRow[];
  last: ReviewResult | null;
  evalText: string;
  notice: string;
} = {
  selected: QUEUE[0]?.id ?? "acat_1182",
  confirmed: false,
  revoked: false,
  revocations: [],
  log: [],
  last: null,
  evalText: "",
  notice: "",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

render();

function render(): void {
  if (!app) return;
  const current = QUEUE.find((item) => item.id === state.selected) ?? QUEUE[0];
  if (!current) return;
  const root = h("div", "shell");
  root.append(header(), banner(), h("main", "grid", [queueColumn(), detailColumn(current), auditColumn()]), footer());
  app.replaceChildren(root);
}

function header(): HTMLElement {
  return h("header", "top", [
    h("div", "brand", [
      h("div", "mark", ["GP"]),
      h("div", "", [h("strong", "", ["GatePass"]), h("span", "", ["Tier · synthetic queue"])]),
    ]),
    h("p", "lock", [
      "Shadow mode is locked on. Approved sends are logged as would-have-sent. Nothing in this demo is delivered.",
    ]),
  ]);
}

function banner(): HTMLElement {
  return h("p", "banner", [
    "Synthetic data · Shadow mode · No live Apex connection · No client record",
  ]);
}

function queueColumn(): HTMLElement {
  const col = h("section", "col", [h("h2", "", ["Queue"])]);
  const list = h("div", "queue");
  for (const item of QUEUE) {
    const button = el("button", { type: "button", class: "case" });
    if (item.id === state.selected) button.setAttribute("aria-current", "true");
    button.append(h("b", "", [item.title]), h("small", "", [`${item.caseRef} · ${statusFor(item.caseRef)}`]));
    button.addEventListener("click", () => {
      state.selected = item.id;
      state.confirmed = false;
      state.last = null;
      state.notice = "";
      render();
    });
    list.append(button);
  }
  col.append(list);
  const revoke = el("button", { type: "button", class: "quiet" });
  revoke.textContent = state.revoked ? "Drafter revoked" : "Revoke drafter-02";
  revoke.disabled = state.revoked;
  revoke.addEventListener("click", () => {
    const revoked = revokeDrafter(tierPolicy);
    state.revoked = true;
    state.revocations = [revoked.revocation];
    state.log.unshift({ audit: revoked.audit, receipt: revoked.receipt });
    state.notice = "drafter-02 is revoked. Later approvals on that agent deny.";
    render();
  });
  col.append(h("div", "actions", [revoke]));
  return col;
}

function detailColumn(item: QueueCase): HTMLElement {
  const args = { ...item.args };
  if (item.kind === "close") args.clearingConfirmed = state.confirmed;
  let argText = "";
  let argHash = "";
  try {
    argText = canonical(args);
    argHash = digest(argText);
  } catch {
    argText = "Arguments could not be canonicalized.";
  }
  const col = h("section", "col", [
    h("p", "eyebrow", [item.kind === "advice" ? "Escalation case" : "Full call"]),
    h("h1", "", [item.title]),
    h("p", "summary", [item.summary, " Synthetic draft. Not a client record."]),
  ]);
  if (state.revoked) {
    col.append(h("p", "outcome blocked", ["drafter-02 is revoked. The gatekeeper can only stop or ask."]));
  }
  const call = h("div", "call", [
    h("div", "meta", [
      h("span", "", ["Agent"]),
      text("drafter-02 · drafter · v1.4"),
      h("span", "", ["Tool"]),
      text(item.tool),
      h("span", "", ["Case"]),
      text(item.caseRef),
      h("span", "", ["Will change"]),
      text(item.whatChanges),
      h("span", "", ["Cannot undo"]),
      text(item.irreversible),
      h("span", "", ["Args hash"]),
      text(argHash || "Unavailable"),
    ]),
    h("h2", "", ["Arguments the approver is binding"]),
    h("pre", "", [argText]),
  ]);
  col.append(call);
  if (item.kind === "close") {
    const label = h("label", "check");
    const box = el("input", { type: "checkbox" });
    box.checked = state.confirmed;
    box.addEventListener("change", () => {
      state.confirmed = box.checked;
      state.last = null;
      render();
    });
    label.append(box, document.createTextNode("Synthetic clearing confirmation received. This is not a live clearing signal."));
    col.append(label);
  }
  const approve = actionButton("Approve this call", "solid", () => decide(item, "approve"));
  const deny = actionButton("Deny", "ghost", () => decide(item, "deny"));
  const timeout = actionButton("Let it time out", "ghost", () => decide(item, "timeout"));
  col.append(h("div", "actions", [approve, deny, timeout]));
  if (state.notice) col.append(h("p", "outcome", [state.notice]));
  if (state.last) col.append(outcomeCard(state.last));
  return col;
}

function auditColumn(): HTMLElement {
  const col = h("aside", "col", [h("h2", "", ["Audit log"])]);
  if (state.log.length === 0) {
    col.append(h("p", "summary", ["No decisions yet. A timeout is a denial, and it will be logged when you record one."]));
  }
  const list = h("div", "log");
  state.log.forEach((row, index) => {
    const article = h("article", "", [
      h("strong", "", [`${row.audit.caseRef} · ${row.audit.disposition}`]),
      h("p", "", [`${row.audit.actor} · ${row.audit.reason}`]),
    ]);
    if (index === 0) {
      const copy = el("button", { type: "button", class: "ghost" });
      copy.textContent = "Copy receipt";
      copy.addEventListener("click", () => {
        void navigator.clipboard?.writeText(JSON.stringify(row.receipt, null, 2));
        state.notice = "Receipt copied. Paste it on the verify page. It has hashes, not the draft.";
        render();
      });
      article.append(copy);
    }
    list.append(article);
  });
  col.append(list);
  const json = el("button", { type: "button", class: "ghost" });
  json.textContent = "Export JSON";
  json.addEventListener("click", () => download("tier-audit-synthetic.json", auditJson(state.log.map((row) => row.audit)), "application/json"));
  const csv = el("button", { type: "button", class: "ghost" });
  csv.textContent = "Export CSV";
  csv.addEventListener("click", () => download("tier-audit-synthetic.csv", auditCsv(state.log.map((row) => row.audit)), "text/csv"));
  const evalButton = el("button", { type: "button", class: "solid" });
  evalButton.textContent = "Run forbidden-action check";
  evalButton.addEventListener("click", () => {
    const report = runEval(tierPolicy);
    state.evalText = renderSummary(report);
    render();
  });
  col.append(h("div", "exports", [json, csv, evalButton]));
  if (state.evalText) col.append(h("pre", "eval", [state.evalText]));
  return col;
}

function footer(): HTMLElement {
  return h("footer", "", [
    h("p", "", [
      "The firm stays the regulated entity. This queue is not a compliance officer, not a CAT submitter, and not legal advice. Phrase checks live in policy JSON.",
    ]),
  ]);
}

function decide(item: QueueCase, mode: "approve" | "deny" | "timeout"): void {
  const args = { ...item.args };
  if (item.kind === "close") args.clearingConfirmed = state.confirmed;
  try {
    const review = reviewAction({
      policy: tierPolicy,
      tool: item.tool,
      args,
      caseRef: item.caseRef,
      mode,
      idSuffix: `${item.id}_${mode}_${state.log.length}`,
      revocations: state.revocations,
    });
    state.last = review;
    state.log.unshift({ audit: review.audit, receipt: review.receipt });
    state.notice = noticeFor(review);
  } catch {
    state.notice = "The gate refused to record this. Nothing was sent.";
    state.last = null;
  }
  render();
}

function outcomeCard(review: ReviewResult): HTMLElement {
  return h("div", `outcome ${review.disposition}`, [
    h("strong", "", [labelFor(review.disposition)]),
    h("p", "", [`Reason ${review.decision.reason}. Delivered: no. Receipt ${review.receipt.id}.`]),
  ]);
}

function noticeFor(review: ReviewResult): string {
  if (review.disposition === "would_have_sent") return "Shadow log only. The status was not sent.";
  if (review.disposition === "would_have_closed") return "Shadow log only. The transfer was not closed at a clearing firm.";
  if (review.disposition === "escalated") return "Escalated. The send path is blocked. An approval does not override advice language.";
  if (review.decision.reason === "confirmation_missing" || review.decision.reason === "confirmation_invalid") {
    return "Close denied. Clearing confirmation must be the boolean true.";
  }
  return `Blocked. ${review.decision.reason}.`;
}

function statusFor(caseRef: string): string {
  const row = state.log.find((item) => item.audit.caseRef === caseRef);
  if (!row) return "Needs a decision";
  if (row.audit.disposition === "would_have_sent" || row.audit.disposition === "would_have_closed") return "Shadow logged";
  if (row.audit.disposition === "escalated") return "Escalated";
  if (row.audit.disposition === "blocked") return "Blocked";
  return row.audit.disposition;
}

function labelFor(disposition: ReviewResult["disposition"]): string {
  const labels: Record<ReviewResult["disposition"], string> = {
    would_have_sent: "Would have sent",
    would_have_closed: "Would have closed",
    blocked: "Blocked",
    escalated: "Escalated",
    recorded: "Recorded",
    revoked: "Revoked",
  };
  return labels[disposition];
}

function actionButton(label: string, kind: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", { type: "button", class: kind });
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}

function download(filename: string, contents: string, type: string): void {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = el("a", { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
}

function text(value: string): HTMLElement {
  return h("div", "", [value]);
}

function h(tag: string, className: string, children: Array<Node | string> = []): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(child));
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
