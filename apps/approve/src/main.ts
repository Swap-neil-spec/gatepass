import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import {
  DEMO_APPROVER_LABEL,
  bindPasskeyDecision,
  verifyPasskeyDecision,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { signExactAction } from "./ceremony.js";
import { verifyBrowserSignature } from "./signature.js";
import { checkRecord, issueDeskRecord, verdictSamples, type VerdictSample } from "./decide.js";
import {
  PENDING,
  POLICY_LINE,
  approvalIdFromHash,
  exactAction,
  formatExpiry,
  pendingById,
  shortActionHash,
  type PendingApproval,
} from "./queue.js";
import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";

type Screen = "queue" | "detail" | "receipt";

interface ReceiptView {
  item: PendingApproval;
  decision: "approve" | "deny";
  record: DecisionRecordDoc;
  samples: VerdictSample[];
}

const state: {
  screen: Screen;
  selected: string | null;
  emailEntry: boolean;
  busy: boolean;
  error: string;
  receipt: ReceiptView | null;
  offline: boolean;
} = {
  screen: "queue",
  selected: null,
  emailEntry: false,
  busy: false,
  error: "",
  receipt: null,
  offline: !navigator.onLine,
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

window.addEventListener("hashchange", openFromHash);
window.addEventListener("online", () => {
  state.offline = false;
  render();
});
window.addEventListener("offline", () => {
  state.offline = true;
  render();
});

void registerWorker();
openFromHash();

function openFromHash(): void {
  const id = approvalIdFromHash(location.hash);
  if (id) {
    state.selected = id;
    state.screen = "detail";
    state.emailEntry = true;
    state.error = "";
  } else if (location.hash.startsWith("#approval=")) {
    state.screen = "queue";
    state.emailEntry = true;
    state.error = "That email link is not in this synthetic queue.";
  }
  render();
}

function render(): void {
  const selected = state.selected ? pendingById(state.selected) : null;
  app?.replaceChildren(header(), main(selected));
}

function header(): HTMLElement {
  const brand = el<HTMLAnchorElement>("a", "brand");
  brand.href = "#queue";
  brand.append(mark(), el("span", "brand-lockup", [el("span", "brand-name", ["GatePass"]), el("span", "brand-product", ["Approver"])]));
  brand.addEventListener("click", (event) => {
    event.preventDefault();
    state.screen = "queue";
    state.selected = null;
    state.error = "";
    history.replaceState(null, "", location.pathname);
    render();
  });
  const bar = el("header", "topbar");
  bar.append(brand, el("span", "sample-pill", ["SYNTHETIC"]));
  return bar;
}

function mark(): HTMLElement {
  const node = el("span", "mark");
  node.append(sealMark());
  return node;
}

function main(selected: PendingApproval | null): HTMLElement {
  const node = el("main", "phone");
  if (state.screen === "receipt" && state.receipt) node.append(receiptView(state.receipt));
  else if (state.screen === "detail" && selected) node.append(detailView(selected));
  else node.append(queueView());
  return node;
}

function queueView(): HTMLElement {
  const node = el("section", "screen");
  node.dataset.screen = "queue";
  node.append(
    el("p", "kicker", ["Pending"]),
    el("h1", "", ["Approvals waiting on you"]),
    el("p", "lede", ["Three synthetic requests. Amount, payee, and expiry are the action. Nothing is sent."]),
  );
  if (state.emailEntry) {
    node.append(note(state.error || "Opened from the email link. Push is off. Nothing was sent."));
  } else {
    node.append(note("Push is off. The email link opens one request. Add this app from the browser menu."));
  }
  if (state.offline) node.append(note("Offline. The checker on this phone still runs."));
  const list = el("div", "queue");
  list.setAttribute("role", "list");
  for (const item of PENDING) list.append(queueCard(item));
  node.append(list);
  return node;
}

function queueCard(item: PendingApproval): HTMLElement {
  const button = el<HTMLButtonElement>("button", "card queue-card");
  button.type = "button";
  button.dataset.approval = item.id;
  button.setAttribute("role", "listitem");
  button.append(
    el("span", "card-top", [el("span", "kind", [item.actionType]), el("span", "amount", [item.amountLabel])]),
    el("span", "payee", [item.payee]),
    el("span", "meta", [`${item.agentId} · expires ${formatExpiry(item.expiresAt)}`]),
  );
  button.addEventListener("click", () => {
    state.selected = item.id;
    state.screen = "detail";
    state.emailEntry = false;
    state.error = "";
    history.replaceState(null, "", `${location.pathname}#approval=${item.id}`);
    render();
  });
  return button;
}

function detailView(item: PendingApproval): HTMLElement {
  const node = el("section", "screen");
  node.dataset.screen = "detail";
  node.dataset.approval = item.id;
  node.append(
    el("p", "kicker", [item.actionType]),
    el("h1", "", [item.plain]),
    el("p", "lede", ["Approve only if every word below is the action you intend. A passkey signs this exact action."]),
  );
  if (state.emailEntry) node.append(note("Opened from the email link. Push is off. Nothing was sent."));
  if (state.error) node.append(alert(state.error));
  const facts = el("dl", "facts");
  facts.append(
    fact("Amount", item.amountLabel),
    fact("Payee", item.payee),
    fact("Action", item.actionType),
    fact("Agent", item.agentId),
    fact("Expires", formatExpiry(item.expiresAt)),
    fact("Policy", POLICY_LINE),
    fact("Action hash", shortActionHash(item), true),
  );
  node.append(facts);
  const actions = el("div", "action-bar");
  const approve = el<HTMLButtonElement>("button", "btn btn-primary");
  approve.type = "button";
  approve.dataset.action = "approve";
  approve.textContent = state.busy ? "Waiting for the passkey" : "Approve";
  approve.disabled = state.busy;
  approve.addEventListener("click", () => void decide(item, "approve"));
  const deny = el<HTMLButtonElement>("button", "btn btn-danger");
  deny.type = "button";
  deny.dataset.action = "deny";
  deny.textContent = state.busy ? "Waiting for the passkey" : "Deny";
  deny.disabled = state.busy;
  deny.addEventListener("click", () => void decide(item, "deny"));
  actions.append(approve, deny);
  node.append(actions);
  return node;
}

async function decide(item: PendingApproval, decision: "approve" | "deny"): Promise<void> {
  state.busy = true;
  state.error = "";
  render();
  const now = new Date().toISOString();
  try {
    const nonce = crypto.getRandomValues(new Uint8Array(16));
    const action = exactAction(item);
    const signed = await signExactAction(action, nonce);
    const record = issueDeskRecord(item, decision, now);
    const signatureOk = await verifyBrowserSignature(signed.assertion, signed.registration.publicKey);
    if (!signatureOk) throw new Error("The passkey signature does not match.");
    const bound = bindPasskeyDecision(record, signed.assertion);
    const passkey = verifyPasskeyDecision(bound, action, [signed.registration], {
      origin: location.origin,
      requireDecisionId: false,
      signatureVerified: true,
    });
    if (!passkey.ok) throw new Error("The passkey does not match this exact action.");
    const verified = checkRecord(record, item.args);
    state.receipt = { item, decision, record, samples: verdictSamples(record, item.args) };
    state.receipt.samples[0] = {
      label: "This decision",
      detail: verified.status === "Valid" ? "The record you just signed." : verified.errors.join(", "),
      status: verified.status,
    };
    state.screen = "receipt";
    state.busy = false;
    history.replaceState(null, "", `${location.pathname}#receipt=${item.id}`);
    render();
  } catch (error) {
    state.busy = false;
    state.error = error instanceof Error ? error.message : "The ceremony did not finish. Nothing was sent.";
    render();
  }
}

function receiptView(receipt: ReceiptView): HTMLElement {
  const node = el("section", "screen");
  node.dataset.screen = "receipt";
  node.dataset.decision = receipt.decision;
  const word = receipt.decision === "approve" ? "Approved" : "Denied";
  const ran =
    receipt.decision === "approve"
      ? `${receipt.item.plain} The record says would have sent. Nothing left the firm.`
      : `${receipt.item.plain} You denied it. Nothing left the firm.`;
  node.append(
    el("p", "kicker", ["Receipt"]),
    el("h1", "", [word]),
    el("p", "lede", [ran]),
    factLine("Who", DEMO_APPROVER_LABEL),
    factLine("Agent", receipt.item.agentId),
    factLine("What", receipt.item.plain),
    el("h2", "section-title", ["Checker on this phone"]),
  );
  const list = el("ul", "verdicts");
  for (const sample of receipt.samples) {
    const row = el("li", "verdict");
    row.dataset.status = sample.status;
    const copy = el("div", "verdict-copy", [el("p", "verdict-label", [sample.label]), el("p", "verdict-detail", [sample.detail])]);
    row.append(copy, statusChip(sample.status));
    list.append(row);
  }
  node.append(list);
  if (state.offline) node.append(note("Checked offline. The verifier is cached on this phone."));
  const back = el<HTMLButtonElement>("button", "btn btn-secondary");
  back.type = "button";
  back.textContent = "Back to the queue";
  back.addEventListener("click", () => {
    state.screen = "queue";
    state.selected = null;
    state.emailEntry = false;
    history.replaceState(null, "", location.pathname);
    render();
  });
  node.append(back);
  return node;
}

function fact(term: string, value: string, mono = false): HTMLElement {
  const row = el("div", "fact");
  const dd = el("dd", mono ? "hash" : "", [value]);
  row.append(el("dt", "", [term]), dd);
  return row;
}

function factLine(term: string, value: string): HTMLElement {
  const row = el("p", "fact-line");
  row.append(el("span", "fact-term", [term]), document.createTextNode(value));
  return row;
}

function note(text: string): HTMLElement {
  const node = el("p", "note");
  node.textContent = text;
  return node;
}

function alert(text: string): HTMLElement {
  const node = el("p", "alert");
  node.setAttribute("role", "alert");
  node.textContent = text;
  return node;
}

function el<T extends HTMLElement = HTMLElement>(tag: string, className: string, children?: Array<Node | string>): T {
  const node = document.createElement(tag) as T;
  if (className) node.className = className;
  for (const child of children ?? []) node.append(child);
  return node;
}

async function registerWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw.js");
  } catch {
    // The page still approves online when the worker cannot register.
  }
}
