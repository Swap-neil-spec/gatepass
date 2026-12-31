import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";
import {
  DEMO_APPROVER_LABEL,
  bindPasskeyDecision,
  passkeyContext,
  verifyPasskeyDecision,
  type DecisionRecordDoc,
} from "@gatepass/kit";
import { signExactAction } from "./ceremony.js";
import { GUIDE } from "./demo-copy.js";
import { challengeBinds, verifyBrowserSignature } from "./signature.js";
import { checkRecord, issueDeskRecord, verdictSamples, type VerdictSample } from "./decide.js";
import { shareUrl } from "../../verify/src/share.js";
import {
  PENDING,
  POLICY_LINE,
  approvalIdFromHash,
  exactAction,
  formatExpiry,
  pendingById,
  shortActionHash,
  waitingItems,
  type DeskDecision,
  type PendingApproval,
} from "./queue.js";
import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import "../../../packages/ui/src/redesign.css";

type Screen = "queue" | "detail" | "receipt";

interface ReceiptView {
  item: PendingApproval;
  decision: "approve" | "deny";
  record: DecisionRecordDoc;
  samples: VerdictSample[];
}

const GUIDE_KEY = "gp-approver-guide";
const DONE_KEY = "gp-approver-done";

const state: {
  screen: Screen;
  selected: string | null;
  emailEntry: boolean;
  busy: boolean;
  error: string;
  receipt: ReceiptView | null;
  offline: boolean;
  guideStep: number | null;
  done: Record<string, DeskDecision>;
} = {
  screen: "queue",
  selected: null,
  emailEntry: false,
  busy: false,
  error: "",
  receipt: null,
  offline: !navigator.onLine,
  guideStep: readGuide() ? null : 1,
  done: readDone(),
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

initTheme();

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
  const parts: Node[] = [header(), productNav(), main(selected), productFooter()];
  if (state.guideStep) parts.push(guideDialog(state.guideStep));
  app?.replaceChildren(...parts);
  if (state.guideStep) document.getElementById("guide-next")?.focus();
}


function productNav(): HTMLElement {
  const nav = el("nav", "product-nav");
  nav.setAttribute("aria-label", "Product");
  const links: Array<[string, string]> = [
    ["Home", "https://usegatepass.com/"],
    ["Approve", "/approve/"],
    ["Verify", "https://verify.usegatepass.com/"],
    ["Guard", "https://usegatepass.com/guard/"],
    ["Trust", "https://usegatepass.com/trust/"],
    ["GitHub", "https://github.com/Swap-neil-spec/gatepass"],
    ["Request access", "https://signup.usegatepass.com/"],
  ];
  for (const [label, href] of links) {
    const a = el<HTMLAnchorElement>("a", "");
    a.href = href;
    a.textContent = label;
    if (label === "Approve") a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  return nav;
}

function productFooter(): HTMLElement {
  const foot = el("footer", "product-foot");
  foot.append(productNav());
  const note = el("p", "");
  note.textContent = "Example requests only. Nothing is sent.";
  foot.append(note);
  return foot;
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
  const tools = el("div", "top-tools");
  if (state.offline) {
    const offline = el("span", "net-pill", ["Offline"]);
    offline.dataset.net = "offline";
    tools.append(offline);
  }
    tools.append(el("span", "sample-pill", ["Example"]), themeToggle());
  const bar = el("header", "topbar");
  bar.append(brand, tools);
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
    el("p", "lede", ["Three example requests. The amount, the payee, and the expiry are the action. Nothing is sent."]),
  );
  if (state.error) {
    const problem = alert(state.error);
    problem.dataset.state = "error";
    node.append(problem);
  } else if (state.emailEntry) {
    node.append(note("Opened from the email link. Push is off. Nothing was sent."));
  } else {
    node.append(note("Push is off. The email link opens one request. Add this app from the browser menu."));
  }
  if (state.offline) node.append(note("Offline. The checker on this phone still runs."));
  const waiting = waitingItems(state.done);
  const finished = PENDING.filter((item) => state.done[item.id]);
  if (waiting.length === 0) {
    const empty = el("section", "empty");
    empty.dataset.state = "empty";
    empty.append(
      el("h2", "", ["Nothing is waiting"]),
      el("p", "", ["You answered the example requests. Nothing was sent."]),
    );
    node.append(empty);
  } else {
    const list = el("ul", "queue");
    for (const item of waiting) list.append(queueCard(item));
    node.append(list);
  }
  if (finished.length > 0) {
    node.append(el("h2", "section-title", ["Answered"]));
    const doneList = el("ul", "queue");
    for (const item of finished) doneList.append(queueCard(item));
    node.append(doneList);
  }
  return node;
}

function queueCard(item: PendingApproval): HTMLElement {
  const itemHost = el("li", "queue-item");
  const button = el<HTMLButtonElement>("button", "card queue-card");
  button.type = "button";
  button.dataset.approval = item.id;
  const decision = state.done[item.id];
  if (decision) button.dataset.decision = decision;
  button.append(
    el("span", "amount", [item.amountLabel]),
    el("span", "summary", [item.plain]),
    el("span", "meta", [`${item.actionType} · ${item.agentId} · expires ${formatExpiry(item.expiresAt)}`]),
  );
  if (decision) button.append(el("span", decision === "approve" ? "pill pill-approve" : "pill pill-deny", [decision === "approve" ? "Approved" : "Denied"]));
  button.addEventListener("click", () => {
    state.selected = item.id;
    state.screen = "detail";
    state.emailEntry = false;
    state.error = "";
    history.replaceState(null, "", `${location.pathname}#approval=${item.id}`);
    render();
  });
  itemHost.append(button);
  return itemHost;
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
    fact(item.actionType === "payee change" ? "Change" : "Amount", item.amountLabel),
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
  approve.textContent = state.busy ? "Waiting for the passkey" : "Approve this request";
  approve.disabled = state.busy;
  approve.addEventListener("click", () => void decide(item, "approve"));
  const deny = el<HTMLButtonElement>("button", "btn btn-danger");
  deny.type = "button";
  deny.dataset.action = "deny";
  deny.textContent = state.busy ? "Waiting for the passkey" : "Deny this request";
  deny.disabled = state.busy;
  deny.addEventListener("click", () => void decide(item, "deny"));
  actions.append(approve, deny, el("p", "action-note", ["Deny leaves the money where it is."]));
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
    const place = passkeyContext({ hostname: location.hostname, origin: location.origin });
    if (!place) throw new Error("This address cannot host the passkey. Open https://usegatepass.com/approve or http://localhost:4177.");
    const signed = await signExactAction(action, nonce);
    const record = issueDeskRecord(item, decision, now);
    const signatureOk = await verifyBrowserSignature(signed.assertion, signed.registration.publicKey);
    if (!signatureOk) throw new Error("The passkey signature does not match.");
    const bound = bindPasskeyDecision(record, signed.assertion);
    const passkey = verifyPasskeyDecision(bound, action, [signed.registration], {
      origin: place.origin,
      rpId: place.rpId,
      nonce,
      signatureVerified: true,
    });
    const denialSigned =
      decision === "deny" &&
      record.approverId === null &&
      passkey.errors.length === 1 &&
      passkey.errors[0] === "approver_mismatch" &&
      challengeBinds(signed.assertion, action, nonce);
    if (!passkey.ok && !denialSigned) {
      throw new Error(`The passkey does not match this exact action. ${passkey.errors.join(", ")}`);
    }
    const verified = checkRecord(record, item.args);
    state.done[item.id] = decision;
    writeDone(state.done);
    state.guideStep = null;
    writeGuide();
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
  const open = el<HTMLAnchorElement>("a", "btn btn-primary");
  open.href = shareUrl("https://verify.usegatepass.com", "/", JSON.stringify(receipt.record));
  open.textContent = "Open in verify";
  node.append(open);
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

function guideDialog(step: number): HTMLElement {
  const index = Math.min(Math.max(step, 1), GUIDE.length) - 1;
  const current = GUIDE[index];
  if (!current) return el("div", "");
  const back = el("div", "guide-back");
  back.dataset.guide = String(index + 1);
  const dialog = el("section", "guide");
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "guide-title");
  const next = el<HTMLButtonElement>("button", "btn btn-primary");
  next.type = "button";
  next.id = "guide-next";
  next.textContent = index === GUIDE.length - 1 ? "Open the $250.00 wire" : "Next";
  next.addEventListener("click", () => {
    if (index < GUIDE.length - 1) {
      state.guideStep = index + 2;
      render();
      return;
    }
    finishGuide(state.selected ?? "wire-4401");
  });
  const skip = el<HTMLButtonElement>("button", "btn btn-secondary");
  skip.type = "button";
  skip.dataset.action = "skip-guide";
  skip.textContent = "Skip the introduction";
  skip.addEventListener("click", () => finishGuide(null));
  dialog.append(
    el("p", "kicker", [`Step ${index + 1} of ${GUIDE.length}`]),
    el("h2", "", [current.title]),
    el("p", "lede", [current.body]),
    next,
    skip,
  );
  const title = dialog.querySelector("h2");
  if (title) title.id = "guide-title";
  back.append(dialog);
  return back;
}

function finishGuide(openId: string | null): void {
  state.guideStep = null;
  writeGuide();
  if (openId && pendingById(openId)) {
    state.selected = openId;
    state.screen = "detail";
    state.error = "";
    history.replaceState(null, "", `${location.pathname}#approval=${openId}`);
  }
  render();
}

function readGuide(): boolean {
  try {
    return sessionStorage.getItem(GUIDE_KEY) === "done";
  } catch {
    return false;
  }
}

function writeGuide(): void {
  try {
    sessionStorage.setItem(GUIDE_KEY, "done");
  } catch {
    /* The introduction can show again on the next visit. */
  }
}

function readDone(): Record<string, DeskDecision> {
  try {
    const value = JSON.parse(sessionStorage.getItem(DONE_KEY) ?? "{}") as Record<string, unknown>;
    const done: Record<string, DeskDecision> = {};
    for (const [id, decision] of Object.entries(value)) {
      if (decision === "approve" || decision === "deny") done[id] = decision;
    }
    return done;
  } catch {
    return {};
  }
}

function writeDone(done: Record<string, DeskDecision>): void {
  try {
    sessionStorage.setItem(DONE_KEY, JSON.stringify(done));
  } catch {
    /* The queue still shows the answer until reload. */
  }
}

async function registerWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const base = import.meta.env.BASE_URL;
    const registration = await navigator.serviceWorker.register(`${base}sw.js`, { scope: base });
    const worker = registration.waiting ?? registration.installing;
    if (worker && !navigator.serviceWorker.controller) worker.postMessage({ type: "SKIP_WAITING" });
  } catch {
    // The page still approves online when the worker cannot register.
  }
}
