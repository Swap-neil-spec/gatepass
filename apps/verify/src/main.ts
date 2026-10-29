import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import tierPolicy from "../../../packages/kit/policy/tier.json";
import {
  buildSampleChain,
  tamperReceipt,
  verifyPayload,
  type Receipt,
  type VerificationView,
} from "@gatepass/kit";

const sample = buildSampleChain(tierPolicy);
const tampered = tamperChain();

type Mode = "sample" | "tampered" | "paste";

const state: {
  mode: Mode;
  paste: string;
  submitted: boolean;
  loading: boolean;
  view: VerificationView | null;
  focusId: string | undefined;
  motion: "" | "is-in" | "is-bad";
} = {
  mode: "sample",
  paste: "",
  submitted: false,
  loading: false,
  view: verifyPayload(sample),
  focusId: sample.focusId,
  motion: "is-in",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

const shell = document.createElement("div");
shell.append(topbar(), stage());
app.replaceChildren(shell);
renderPanel();

function topbar(): HTMLElement {
  const right = h("div", "top-actions", [h("span", "pill pill-pending", ["Synthetic"])]);
  if (isHosted()) right.append(copyDemoLink());
  return h("header", "topbar", [
    h("div", "brand", [
      h("span", "mark", ["GP"]),
      h("span", "brand-lockup", [
        h("span", "brand-name", ["GatePass"]),
        h("span", "brand-line", ["Authenticator for agents"]),
      ]),
    ]),
    right,
  ]);
}

function isHosted(): boolean {
  return location.hostname !== "localhost" && location.hostname !== "127.0.0.1" && location.hostname !== "";
}

function copyDemoLink(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
  button.textContent = "Copy demo link";
  button.addEventListener("click", () => {
    void navigator.clipboard?.writeText(location.href);
    toast("Link copied");
  });
  return button;
}

function stage(): HTMLElement {
  const node = h("main", "stage", [
    h("section", "hero", [
      h("h1", "", ["Check a receipt."]),
      h("p", "", ["A signed yes you can open anywhere. No account."]),
    ]),
  ]);
  const modes = h("div", "modes", [], { role: "tablist", "aria-label": "Receipt source" });
  modes.append(
    modeButton("Sample", "sample"),
    modeButton("Tampered", "tampered"),
    modeButton("Paste", "paste"),
  );
  node.append(modes, h("div", "", [], { id: "panel" }));
  return node;
}

function modeButton(label: string, mode: Mode): HTMLButtonElement {
  const button = el("button", { type: "button", role: "tab" });
  button.textContent = label;
  button.dataset.mode = mode;
  button.addEventListener("click", () => selectMode(mode));
  return button;
}

function selectMode(mode: Mode): void {
  state.mode = mode;
  state.loading = false;
  document.querySelectorAll<HTMLButtonElement>(".modes button").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.mode === mode));
  });
  if (mode === "sample") {
    state.view = verifyPayload(sample);
    state.focusId = sample.focusId;
    state.motion = "is-in";
    renderPanel();
    return;
  }
  if (mode === "tampered") {
    state.view = verifyPayload(tampered);
    state.focusId = sample.focusId;
    state.motion = "is-bad";
    renderPanel();
    return;
  }
  state.view = state.submitted ? verifyPayload(state.paste.trim()) : null;
  state.motion = state.view?.tone === "rejected" ? "is-bad" : "is-in";
  renderPanel();
}

function renderPanel(): void {
  const panel = document.querySelector("#panel");
  if (!panel) return;
  document.querySelectorAll<HTMLButtonElement>(".modes button").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.mode === state.mode));
  });
  panel.replaceChildren();
  if (state.mode === "paste") panel.append(pasteForm());
  if (state.loading) {
    panel.append(loadingCard());
    return;
  }
  if (state.mode === "paste" && !state.submitted) {
    panel.append(emptyPaste());
    return;
  }
  if (!state.view) return;
  panel.append(receiptCard(state.view));
  panel.append(h("p", "footnote", ["Sample receipts use the public demo key. A match is a signature check."]));
}

function pasteForm(): HTMLElement {
  const form = h("form", "paste");
  const label = h("label", "", ["Receipt JSON"]);
  label.setAttribute("for", "payload");
  const area = el("textarea", { id: "payload", spellcheck: "false" });
  area.value = state.paste;
  area.addEventListener("input", () => {
    state.paste = area.value;
  });
  const submit = el("button", { type: "submit", class: "btn btn-primary" });
  submit.textContent = "Check receipt";
  form.append(label, area, h("div", "paste-actions", [submit]));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    state.submitted = true;
    state.loading = true;
    state.motion = "is-in";
    renderPanel();
    window.setTimeout(() => {
      state.view = verifyPayload(state.paste.trim() || " ");
      state.focusId = undefined;
      state.loading = false;
      state.motion = state.view.tone === "rejected" ? "is-bad" : "is-in";
      renderPanel();
    }, 160);
  });
  return form;
}

function emptyPaste(): HTMLElement {
  return h("section", "card empty", [
    h("h2", "", ["Paste a receipt to check it."]),
    h("p", "", ["The page reads authorization facts only. A message body does not belong in a receipt."]),
  ]);
}

function loadingCard(): HTMLElement {
  return h("section", "card receipt", [
    h("div", "loading", [h("div", "skel"), h("div", "skel"), h("div", "skel")]),
    h("p", "status-line", ["Checking the signature."], { role: "status" }),
  ]);
}

function receiptCard(view: VerificationView): HTMLElement {
  const focus = view.receipts.find((receipt) => receipt.id === state.focusId) ?? view.receipts.at(-1) ?? null;
  const good = view.tone === "verified";
  const unknown = view.tone === "unknown_issuer";
  const card = h("article", `card receipt ${state.motion}`.trim());
  card.setAttribute("aria-live", "polite");
  card.append(glance(view, focus?.id ?? ""));
  if ((good || unknown) && focus) {
    card.append(fields(focus));
    card.append(hashes(focus));
    if (view.receipts.length > 1) card.append(chain(view, focus.id));
    card.append(advanced(view, focus));
  } else {
    card.append(advanced(view, null));
  }
  return card;
}

function glance(view: VerificationView, id: string): HTMLElement {
  const tone = view.tone === "verified" ? "glance-ok" : view.tone === "unknown_issuer" ? "glance-wait" : "glance-bad";
  const word = view.tone === "verified" ? "Verified" : view.tone === "unknown_issuer" ? "Unknown" : "Invalid";
  const mark = view.tone === "verified" ? "✓" : view.tone === "unknown_issuer" ? "?" : "×";
  return h("div", `glance ${tone}`, [
    h("div", "glance-mark", [mark], { "aria-hidden": "true" }),
    h("p", "glance-word", [word]),
    h("p", "glance-note", [plainReason(view)]),
    h("p", "receipt-id", [id || "No receipt shown"]),
  ]);
}

function fields(receipt: Receipt): HTMLElement {
  const rows: Array<[string, string]> = [
    ["Case", receipt.caseRef],
    ["Action", receipt.action],
    ["Result", resultLabel(receipt.result)],
    ["Agent", `${receipt.agentId} · ${receipt.agentRole}`],
  ];
  const list = h("dl", "fields");
  for (const [label, value] of rows) {
    list.append(h("div", "field", [h("dt", "", [label]), h("dd", "", [value])]));
  }
  return list;
}

function hashes(receipt: Receipt): HTMLElement {
  const block = h("div", "hashes");
  block.append(
    hashRow("Args", receipt.argsHash),
    hashRow("Action", receipt.actionHash),
    hashRow("Payload", receipt.payloadHash),
  );
  return block;
}

function hashRow(label: string, value: string): HTMLElement {
  const copy = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
  copy.textContent = "Copy";
  copy.setAttribute("aria-label", `Copy ${label.toLowerCase()} hash`);
  copy.addEventListener("click", () => {
    void navigator.clipboard?.writeText(value);
    toast("Copied");
  });
  return h("div", "hash", [h("span", "", [label]), h("code", "mono", [shortHash(value)]), copy]);
}

function advanced(view: VerificationView, receipt: Receipt | null): HTMLElement {
  const details = el("details", { class: "advanced" });
  const summary = document.createElement("summary");
  summary.textContent = "Signature details";
  details.append(summary);
  const list = h("dl", "fields");
  const technical = view.errors.length > 0 ? view.errors.join(", ") : "Signature matches.";
  list.append(h("div", "field", [h("dt", "", ["Check"]), h("dd", "mono", [technical])]));
  if (receipt) {
    list.append(
      h("div", "field", [h("dt", "", ["Firm"]), h("dd", "", [receipt.firmLabel])]),
      h("div", "field", [h("dt", "", ["Approver"]), h("dd", "", [receipt.approverLabel ?? "Standing policy"])]),
      h("div", "field", [h("dt", "", ["Issued"]), h("dd", "", [formatEt(receipt.executedAt)])]),
      h("div", "field", [h("dt", "", ["Permit"]), h("dd", "mono", [receipt.permitId])]),
      h("div", "field", [h("dt", "", ["Signer"]), h("dd", "mono", [shortHash(receipt.publicKey)])]),
      h("div", "field", [h("dt", "", ["Chain"]), h("dd", "", [chainCopy(view)])]),
    );
  }
  details.append(list);
  return details;
}

function chain(view: VerificationView, current: string): HTMLElement {
  const row = h("div", "chain");
  view.receipts.forEach((receipt, index) => {
    const button = el("button", { type: "button" });
    button.textContent = `${index + 1}. ${receipt.action}`;
    if (receipt.id === current) button.setAttribute("aria-current", "true");
    button.addEventListener("click", () => {
      state.focusId = receipt.id;
      state.motion = "";
      renderPanel();
    });
    row.append(button);
  });
  return row;
}

function plainReason(view: VerificationView): string {
  if (view.tone === "verified") {
    return "The signature matches. These are the authorization facts on the receipt.";
  }
  if (view.tone === "unknown_issuer") {
    return "The signature is valid, but this build does not recognize the signer. Treat the issuer as unknown.";
  }
  if (view.errors.includes("not_json") || view.errors.includes("schema_invalid")) {
    return "This is not a receipt this page can check. Facts are withheld.";
  }
  if (view.errors.includes("payload_too_large")) {
    return "That payload is too large to check here.";
  }
  if (view.errors.includes("chain_broken")) {
    return "These receipts do not link. A middle entry was changed, so the facts are withheld.";
  }
  return "The signature does not match. The payload was changed after signing, so the facts are withheld.";
}

function chainCopy(view: VerificationView): string {
  if (view.chain === "anchored") return `${view.receipts.length} receipts, links intact`;
  if (view.chain === "partial") return "Earlier receipt not included";
  if (view.chain === "single") return "Single receipt";
  return "Link check failed";
}

function resultLabel(result: Receipt["result"]): string {
  const labels: Record<Receipt["result"], string> = {
    recorded: "Recorded",
    would_have_sent: "Would have sent",
    would_have_closed: "Would have closed",
    denied: "Denied",
    escalated: "Escalated",
    revoked: "Revoked",
    executed: "Executed",
  };
  return labels[result];
}

function shortHash(value: string): string {
  const prefix = value.startsWith("sha256:") ? "sha256:" : "";
  const body = value.slice(prefix.length);
  if (body.length <= 18) return value;
  return `${prefix}${body.slice(0, 6)}…${body.slice(-4)}`;
}

function formatEt(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/New_York",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).format(new Date(iso));
}

function tamperChain(): unknown {
  const second = sample.chain[1];
  if (!second) return sample;
  return { chain: [sample.chain[0], tamperReceipt(second)], focusId: sample.focusId };
}

function toast(message: string): void {
  document.querySelector(".toast")?.remove();
  const node = h("div", "toast", [message], { role: "status" });
  document.body.append(node);
  window.setTimeout(() => node.remove(), 1600);
}

function h(tag: string, className: string, children: Array<Node | string> = [], attrs: Record<string, string> = {}): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(child));
  return node;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
