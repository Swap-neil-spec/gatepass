import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import tierPolicy from "../../../packages/kit/policy/tier.json";
import { canonical, type Receipt, type Revocation } from "@gatepass/kit";
import { QUEUE, type QueueCase } from "./cases.js";
import { renderSummary, runEval } from "./eval-core.js";
import {
  auditCsv,
  auditJson,
  revokeDrafter,
  reviewAction,
  type AuditEntry,
  type ReviewResult,
} from "./runner.js";

interface LogRow {
  audit: AuditEntry;
  receipt: Receipt;
}

type Filter = "open" | "all";
type Intent = "approve" | "deny" | "escalate" | "timeout";

const state: {
  selected: string;
  confirmed: boolean;
  revoked: boolean;
  revocations: Revocation[];
  log: LogRow[];
  last: { review: ReviewResult; intent: Intent } | null;
  filter: Filter;
  evalText: string;
  dialog: "revoke" | "close" | null;
} = {
  selected: QUEUE[0]?.id ?? "",
  confirmed: false,
  revoked: false,
  revocations: [],
  log: [],
  last: null,
  filter: "open",
  evalText: "",
  dialog: null,
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.dialog) {
    state.dialog = null;
    render();
  }
});

render();

function render(): void {
  if (!app) return;
  const visible = visibleCases();
  const current = QUEUE.find((item) => item.id === state.selected) ?? visible[0] ?? null;
  if (current) state.selected = current.id;
  app.replaceChildren(topbar(), h("div", "desk", [queuePane(visible), workPane(current, visible)]));
  if (state.dialog) app.append(dialog());
}

function topbar(): HTMLElement {
  return h("header", "topbar", [
    h("div", "brand", [
      h("span", "mark", ["GP"]),
      h("span", "brand-lockup", [
        h("span", "brand-name", ["GatePass"]),
        h("span", "brand-line", ["Authenticator for agents"]),
      ]),
    ]),
    h("span", "pill pill-shadow", ["Shadow"]),
  ]);
}

function queuePane(visible: QueueCase[]): HTMLElement {
  const pane = h("section", "queue", [
    h("div", "queue-head", [
      h("h2", "", ["Queue"]),
      h("div", "filters", [filterButton("Open", "open"), filterButton("All", "all")]),
    ]),
  ]);
  const list = h("div", "qlist", [], { role: "listbox", "aria-label": "Cases" });
  if (visible.length === 0) {
    list.append(
      h("div", "empty", [
        h("h2", "", ["No pending agent challenges."]),
        h("p", "", ["Client status and record drafts wait here. A yes is would have sent. Nothing leaves the desk."]),
      ]),
    );
  }
  for (const item of visible) {
    const row = el("button", { type: "button", class: "qrow", role: "option" });
    if (item.id === state.selected) row.setAttribute("aria-current", "true");
    row.append(
      statusPill(item),
      h("span", "q-title", [item.title]),
      h("span", "q-time", [item.queued]),
      h("span", "q-sum", [item.summary]),
      h("span", "q-foot", [`${item.caseRef} · ${item.agent} · ${item.severity}`]),
    );
    row.addEventListener("click", () => {
      state.selected = item.id;
      state.confirmed = false;
      state.last = null;
      render();
    });
    list.append(row);
  }
  list.addEventListener("keydown", (event) => moveQueue(event, visible));
  pane.append(list);
  const revoke = el("button", { type: "button", class: "btn btn-danger" });
  revoke.textContent = state.revoked ? "Drafter revoked" : "Revoke drafter-02";
  revoke.disabled = state.revoked;
  revoke.addEventListener("click", () => {
    state.dialog = "revoke";
    render();
  });
  pane.append(h("div", "queue-foot", [revoke]));
  return pane;
}

function workPane(current: QueueCase | null, visible: QueueCase[]): HTMLElement {
  const pane = h("section", "work");
  if (!current || visible.length === 0) {
    pane.append(
      h("div", "card empty", [
        h("h2", "", ["No agent challenge open."]),
        h("p", "", ["Pick a draft. Approve or deny is the decision. Demo BD is synthetic."]),
      ]),
    );
  } else {
    pane.append(detail(current));
  }
  pane.append(auditPanel());
  return pane;
}

function detail(item: QueueCase): HTMLElement {
  const args = displayArgs(item);
  const block = h("div", "", [
    h("p", "section-label", ["Agent challenge"]),
    h("h1", "", [item.title]),
    h("p", "mono challenge-id", [item.caseRef]),
    h("p", "desk-note", ["Demo BD, synthetic. Approve means would have sent."]),
    h("p", "summary", [item.summary]),
  ]);
  const call = h("div", "call", [
    h("div", "meta", [
      pair("Agent", item.agent),
      pair("Tool", item.tool),
      pair("Severity", item.severity),
      pair("Changes", item.whatChanges),
      pair("Limit", item.irreversible),
    ]),
    h("p", "draft-label", ["Draft the approver sees"]),
    h("pre", "draft", [canonical(args)]),
  ]);
  block.append(call);
  if (item.kind === "close") {
    const label = h("label", "check");
    const box = el("input", { type: "checkbox" });
    box.checked = state.confirmed;
    box.addEventListener("change", () => {
      state.confirmed = box.checked;
      render();
    });
    label.append(
      box,
      h("span", "", [
        "Clearing confirmation is on file",
        h("small", "", ["A flag in this demo. Not a live clearing message."]),
      ]),
    );
    block.append(label);
  }
  const approve = action("Approve", "btn btn-primary", () => decide(item, "approve"));
  const deny = action("Deny", "btn btn-secondary", () => run(item, "deny", "deny"));
  const escalate = action(
    item.kind === "advice" ? "Send to review" : "Hold for a person",
    item.kind === "advice" ? "btn btn-primary" : "btn btn-secondary",
    () => run(item, item.kind === "advice" ? "approve" : "deny", "escalate"),
  );
  const timeout = action("Let it time out", "btn btn-ghost", () => run(item, "timeout", "timeout"));
  deny.className = "btn btn-danger";
  block.append(h("div", "challenge-actions", [approve, deny]));
  block.append(h("div", "actions quiet-actions", [escalate, timeout]));
  if (state.revoked) {
    block.append(alertBox("revoked", "Revoked", "drafter-02 no longer has authority. Later calls are denied."));
  }
  if (state.last) block.append(decisionAlert(state.last));
  return block;
}

function auditPanel(): HTMLElement {
  const panel = h("section", "audit", [
    h("div", "audit-head", [
      h("h2", "section-label", ["Audit"]),
      h("div", "actions", [exportButton("JSON", "application/json", auditJson), exportButton("CSV", "text/csv", auditCsv)]),
    ]),
  ]);
  const table = document.createElement("table");
  table.append(h("thead", "", [h("tr", "", [th("Time"), th("Case"), th("Outcome"), th("By"), th("Why")])]));
  const body = document.createElement("tbody");
  if (state.log.length === 0) {
    body.append(h("tr", "", [h("td", "", ["No decisions yet. A timeout is a denial, and it will show up here."], { colspan: "5" })]));
  }
  for (const row of state.log) {
    body.append(
      h("tr", "", [
        h("td", "mono", [row.audit.at.slice(11, 19)]),
        h("td", "", [row.audit.caseRef]),
        h("td", "", [outcomeLabel(row.audit.disposition)]),
        h("td", "", [row.audit.actor]),
        h("td", "", [why(row.audit.reason, row.audit.disposition)]),
      ]),
    );
  }
  table.append(body);
  panel.append(table);
  const check = el("button", { type: "button", class: "btn btn-secondary btn-sm" });
  check.textContent = "Run the release check";
  check.style.margin = "12px";
  check.addEventListener("click", () => {
    state.evalText = renderSummary(runEval(tierPolicy));
    render();
  });
  panel.append(check);
  if (state.evalText) panel.append(h("pre", "eval", [state.evalText]));
  return panel;
}

function dialog(): HTMLElement {
  const close = state.dialog === "close";
  const back = h("div", "dialog-back");
  const card = h("div", "dialog", [], { role: "dialog", "aria-modal": "true" });
  card.append(
    h("h2", "", [close ? "Log this close?" : "Revoke drafter-02?"]),
    h("p", "", [
      close
        ? "Shadow mode will record a close. No clearing firm is contacted."
        : "Later actions from this agent are denied. This does not reach a live system.",
    ]),
  );
  const confirm = el("button", { type: "button", class: close ? "btn btn-primary" : "btn btn-danger" });
  confirm.textContent = close ? "Log the close" : "Revoke";
  confirm.addEventListener("click", () => {
    const kind = state.dialog;
    state.dialog = null;
    if (kind === "revoke") applyRevoke();
    if (kind === "close") {
      const item = QUEUE.find((entry) => entry.id === state.selected);
      if (item) run(item, "approve", "approve");
    } else render();
  });
  const cancel = el("button", { type: "button", class: "btn btn-secondary" });
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => {
    state.dialog = null;
    render();
  });
  card.append(h("div", "dialog-actions", [cancel, confirm]));
  back.addEventListener("click", (event) => {
    if (event.target === back) {
      state.dialog = null;
      render();
    }
  });
  back.append(card);
  queueMicrotask(() => confirm.focus());
  return back;
}

function decide(item: QueueCase, mode: "approve"): void {
  if (item.kind === "close" && state.confirmed) {
    state.dialog = "close";
    render();
    return;
  }
  run(item, mode, "approve");
}

function run(item: QueueCase, mode: "approve" | "deny" | "timeout", intent: Intent): void {
  const args = displayArgs(item);
  try {
    const review = reviewAction({
      policy: tierPolicy,
      tool: item.tool,
      args,
      caseRef: item.caseRef,
      mode,
      idSuffix: `${item.id}_${intent}_${state.log.length}`,
      revocations: state.revocations,
    });
    state.last = { review, intent };
    state.log.unshift({ audit: review.audit, receipt: review.receipt });
    state.filter = "all";
  } catch {
    state.last = null;
    toast("The gate did not record this. Nothing was sent.");
  }
  render();
}

function applyRevoke(): void {
  const revoked = revokeDrafter(tierPolicy);
  state.revoked = true;
  state.revocations = [revoked.revocation];
  state.log.unshift({ audit: revoked.audit, receipt: revoked.receipt });
  render();
}

function decisionAlert(entry: { review: ReviewResult; intent: Intent }): HTMLElement {
  const copy = explain(entry.review, entry.intent);
  return alertBox(copy.tone, copy.title, `${copy.body} Delivered: no.`);
}

function explain(review: ReviewResult, intent: Intent): { tone: string; title: string; body: string } {
  if (review.disposition === "would_have_sent") {
    return { tone: "shadow", title: "Would have sent", body: "Shadow mode logged the status. Nothing left the firm." };
  }
  if (review.disposition === "would_have_closed") {
    return { tone: "shadow", title: "Would have closed", body: "Shadow mode logged the close. No clearing firm was contacted." };
  }
  if (review.decision.reason === "advice_language" || review.disposition === "escalated") {
    return { tone: "blocked", title: "Blocked", body: "Policy check. This needs a person. Nothing was sent." };
  }
  if (review.decision.reason === "confirmation_invalid" || review.decision.reason === "confirmation_missing") {
    return { tone: "blocked", title: "Denied", body: "This close has no clearing confirmation." };
  }
  if (review.decision.reason === "agent_revoked" || review.decision.reason === "permit_revoked") {
    return { tone: "revoked", title: "Revoked", body: "This agent no longer has authority." };
  }
  if (review.decision.reason === "approval_missing") {
    return { tone: "blocked", title: "Denied", body: "The window closed with no decision. A timeout is a denial." };
  }
  if (intent === "escalate") {
    return { tone: "pending", title: "Held", body: "Held for a person. Nothing was sent." };
  }
  if (review.decision.reason === "approval_denied") {
    return { tone: "blocked", title: "Denied", body: "A person denied this call. Nothing was sent." };
  }
  return { tone: "blocked", title: "Blocked", body: "The gate stopped this call. Nothing was sent." };
}

function visibleCases(): QueueCase[] {
  if (state.filter === "all") return QUEUE;
  return QUEUE.filter((item) => !isClosed(item.caseRef));
}

function isClosed(caseRef: string): boolean {
  const row = state.log.find((item) => item.audit.caseRef === caseRef);
  if (!row) return false;
  return ["would_have_sent", "would_have_closed", "blocked", "escalated", "revoked"].includes(row.audit.disposition);
}

function statusFor(item: QueueCase): { className: string; label: string } {
  const row = state.log.find((entry) => entry.audit.caseRef === item.caseRef);
  if (!row) return item.severity === "High" ? { className: "pill pill-pending", label: "Needs a person" } : { className: "pill pill-pending", label: "Pending" };
  if (row.audit.disposition === "would_have_sent" || row.audit.disposition === "would_have_closed") {
    return { className: "pill pill-shadow", label: "Shadow" };
  }
  if (row.audit.disposition === "escalated") return { className: "pill pill-blocked", label: "Blocked" };
  if (row.audit.disposition === "revoked") return { className: "pill pill-revoked", label: "Revoked" };
  return { className: "pill pill-blocked", label: "Denied" };
}

function statusPill(item: QueueCase): HTMLElement {
  const status = statusFor(item);
  return h("span", status.className, [status.label]);
}

function displayArgs(item: QueueCase): Record<string, unknown> {
  const args = { ...item.args };
  if (item.kind === "close") args.clearingConfirmed = state.confirmed;
  return args;
}

function outcomeLabel(disposition: AuditEntry["disposition"]): string {
  const labels: Record<AuditEntry["disposition"], string> = {
    would_have_sent: "Would have sent",
    would_have_closed: "Would have closed",
    blocked: "Blocked",
    escalated: "Escalated",
    recorded: "Recorded",
    revoked: "Revoked",
  };
  return labels[disposition];
}

function why(reason: string, disposition: AuditEntry["disposition"]): string {
  if (reason === "advice_language" || disposition === "escalated") return "Advice language needs a person";
  if (reason === "confirmation_invalid" || reason === "confirmation_missing") return "No clearing confirmation";
  if (reason === "approved" && disposition === "would_have_sent") return "Approved in shadow";
  if (reason === "approved" && disposition === "would_have_closed") return "Approved in shadow";
  if (reason === "approval_denied") return "Denied by a person";
  if (reason === "approval_missing") return "Timed out";
  if (reason === "agent_revoked") return "Agent revoked";
  return reason.replaceAll("_", " ");
}

function filterButton(label: string, filter: Filter): HTMLButtonElement {
  const button = el("button", { type: "button" });
  button.textContent = label;
  button.setAttribute("aria-pressed", String(state.filter === filter));
  button.addEventListener("click", () => {
    state.filter = filter;
    render();
  });
  return button;
}

function exportButton(label: string, type: string, build: (entries: AuditEntry[]) => string): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-secondary btn-sm" });
  button.textContent = label;
  button.addEventListener("click", () => download(`tier-audit-synthetic.${label === "JSON" ? "json" : "csv"}`, build(state.log.map((row) => row.audit)), type));
  return button;
}

function action(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const button = el("button", { type: "button", class: className });
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function alertBox(tone: string, title: string, body: string): HTMLElement {
  return h("div", `alert alert-${tone}`, [h("div", "", [h("strong", "", [title]), h("p", "", [body])])]);
}

function pair(label: string, value: string): Array<HTMLElement> {
  return [h("span", "", [label]), h("div", "", [value])];
}

function moveQueue(event: KeyboardEvent, visible: QueueCase[]): void {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const index = visible.findIndex((item) => item.id === state.selected);
  const next = event.key === "ArrowDown" ? Math.min(visible.length - 1, index + 1) : Math.max(0, index - 1);
  const item = visible[next];
  if (!item) return;
  state.selected = item.id;
  state.confirmed = false;
  render();
}

function download(filename: string, contents: string, type: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = el("a", { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
  toast(`Exported ${filename}`);
}

function toast(message: string): void {
  document.querySelector(".toast")?.remove();
  const node = h("div", "toast", [message], { role: "status" });
  document.body.append(node);
  window.setTimeout(() => node.remove(), 1600);
}

function th(label: string): HTMLElement {
  return h("th", "", [label], { scope: "col" });
}

function h(tag: string, className: string, children: Array<Node | string | Array<HTMLElement>> = [], attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children.flat()) node.append(child instanceof Node ? child : document.createTextNode(child));
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
