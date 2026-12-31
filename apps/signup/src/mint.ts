import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import "./mint.css";
import "../../../packages/ui/src/redesign.css";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import { mountSpotlight } from "../../../packages/ui/src/spotlight.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";
import { choiceGroup } from "./choices.js";
import { VERIFY_PROD, resolvePublicUrl } from "./links.js";
import { browserShareUrl, mintBrowserRecord, type BrowserTool, type MintResult } from "./mint-record.js";

initTheme();
queueMicrotask(() => mountSpotlight());

const fromVerify = new URLSearchParams(location.search).get("from") === "verify";

const state: {
  caseRef: string;
  tool: BrowserTool;
  note: string;
  error: string;
  minting: boolean;
  result: MintResult | null;
  share: string;
} = {
  caseRef: "NOTE-1001",
  tool: "read_case",
  note: "",
  error: "",
  minting: false,
  result: null,
  share: "",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

render();

function onGatepassHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "usegatepass.com" || host.endsWith(".usegatepass.com");
}

function render(): void {
  const home = onGatepassHost(location.hostname) ? "https://usegatepass.com" : "/";
  const brand = h("a", "brand", [h("span", "mark", [sealMark()]), h("span", "brand-lockup", [h("span", "brand-name", ["GatePass"]), h("span", "brand-line", ["Agent Action Receipts"])])], { href: home });
  app?.replaceChildren(
    h("header", "topbar", [
      brand,
      h("div", "top-actions", [
        themeToggle(),
        h("span", "status-glance", [state.result ? "Record minted." : "Issue in this browser."], { id: "glance-status" }),
      ]),
    ]),
    productNav(),
    h("main", "mint-page", [state.result ? done() : form()]),
  );
}

function form(): HTMLElement {
  const node = document.createElement("form");
  node.className = "access";
  node.noValidate = true;
  node.setAttribute("aria-busy", String(state.minting));
  node.append(
    h("p", "kicker", [fromVerify ? "You checked a record" : "Record of Trust"]),
    h("h1", "", ["Issue a record in this browser."]),
    h("p", "lede", ["Receipt everything. Interrupt rarely."]),
    h("p", "honesty", [
      "A new ed25519 keypair is created in this browser when you mint. It is a public test key for this record. GatePass does not store it and does not host production signing keys. The record is a fixture: nothing was sent.",
    ]),
    h("ol", "next-steps", [
      h("li", "", ["Name a case reference."]),
      h("li", "", ["Choose read a case, or draft a note. Both are standing records."]),
      h("li", "", ["Mint. You get a check link in the form #gp=."]),
    ]),
    field("Case reference", caseInput()),
    tools(),
    field("Note, optional", noteInput()),
    h("p", "field-error", [state.error], state.error ? { id: "mint-error", role: "alert" } : { id: "mint-error" }),
    state.minting ? h("p", "status-line", ["Creating the key and the record."], { role: "status" }) : h("span", ""),
    submit(),
    h("p", "skip", [h("a", "", ["Request access instead"], { href: "/" })]),
  );
  node.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(node);
    state.caseRef = String(data.get("caseRef") ?? "");
    state.note = String(data.get("note") ?? "");
    state.error = "";
    state.minting = true;
    render();
    const wait = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 40;
    window.setTimeout(() => {
      try {
        const result = mintBrowserRecord({ caseRef: state.caseRef, tool: state.tool, note: state.note });
        state.result = result;
        state.share = browserShareUrl(result.record, verifyOrigin());
        state.error = "";
      } catch (error) {
        state.result = null;
        state.error = mintError(error);
      }
      state.minting = false;
      render();
      document.querySelector<HTMLElement>("#mint-result h2")?.focus();
      if (!state.result) document.querySelector<HTMLElement>("#case-ref")?.focus();
    }, wait);
  });
  return node;
}

function done(): HTMLElement {
  const result = state.result;
  if (!result) return h("div", "");
  const link = h("a", "btn btn-primary", ["Open the check"], { href: state.share, id: "open-check" });
  const copy = el("button", { type: "button", class: "btn btn-secondary", id: "copy-mint" });
  copy.textContent = "Copy the check link";
  copy.addEventListener("click", () => {
    copyText(state.share);
    copy.textContent = "Copied";
  });
  return h("section", "card success", [
    h("p", "kicker", ["Fixture record"]),
    statusChip("Valid"),
    h("h2", "", ["Your check link is ready."], { tabindex: "-1" }),
    h("p", "", ["Anyone with this link sees the same signature check. No account."]),
    h("p", "key-line", [state.share]),
    h("p", "", [`Public test key ${shortKey(result.publicKey)}.`]),
    h("p", "honesty", [
      "This key was created in this browser just now. It is a public test key, not a hosted production key. The private key is not saved. Reload and the key is gone. The link still verifies. Nothing was sent.",
    ]),
    h("div", "actions", [link, copy, h("a", "btn btn-secondary", ["Mint another"], { href: "/mint/" })]),
  ], { id: "mint-result" });
}

function caseInput(): HTMLInputElement {
  const input = el("input", {
    id: "case-ref",
    name: "caseRef",
    type: "text",
    maxlength: "32",
    required: "true",
    autocomplete: "off",
    spellcheck: "false",
  });
  input.value = state.caseRef;
  input.addEventListener("input", () => {
    state.caseRef = input.value;
  });
  return input;
}

function noteInput(): HTMLInputElement {
  const input = el("input", {
    id: "note",
    name: "note",
    type: "text",
    maxlength: "80",
    placeholder: "Optional line stored with the case",
  });
  input.value = state.note;
  input.addEventListener("input", () => {
    state.note = input.value;
  });
  return input;
}

function tools(): HTMLElement {
  return choiceGroup({
    label: "Action",
    idPrefix: "tool",
    options: [
      ["read_case", "Read a case"],
      ["draft_status", "Draft a note"],
    ],
    value: state.tool,
    onChange: (tool) => {
      state.tool = tool as BrowserTool;
      render();
      document.getElementById(`tool-${tool}`)?.focus();
    },
  });
}

function submit(): HTMLElement {
  const button = el("button", { type: "submit", class: "btn btn-primary" });
  button.textContent = state.minting ? "Minting" : "Mint a Decision Record";
  if (state.minting) button.disabled = true;
  return h("div", "email-row", [button]);
}

function field(label: string, control: HTMLElement): HTMLElement {
  const node = h("label", "field-label", [label]);
  node.setAttribute("for", control.id);
  return h("div", "field-block", [node, control]);
}

function verifyOrigin(): string {
  return (
    resolvePublicUrl({
      configured: import.meta.env.GATEPASS_VERIFY_URL,
      hostname: location.hostname,
      local: "http://127.0.0.1:4173",
      prodDefault: VERIFY_PROD,
    }) ?? VERIFY_PROD
  );
}

function mintError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "case_ref") return "Use 4 to 32 letters, digits, or hyphens for the case reference.";
  if (code === "note") return "The note can use letters, digits, spaces, and simple punctuation, up to 80 characters.";
  if (code === "tool") return "Choose read a case or draft a note.";
  if (code === "key" || code === "clock") return "This browser could not create a key just now.";
  return "That record could not be signed. Check the case reference and try again.";
}

function shortKey(value: string): string {
  if (value.length <= 18) return value;
  return `${value.slice(0, 8)}…${value.slice(-4)}`;
}

function copyText(text: string): void {
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") return;
  void clipboard.writeText(text);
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

function productNav(): HTMLElement {
  const nav = h("nav", "product-nav");
  nav.setAttribute("aria-label", "Product");
  const links: Array<[string, string]> = [
    ["Home", "https://usegatepass.com/"],
    ["Approve", "https://usegatepass.com/approve/"],
    ["Verify", "https://verify.usegatepass.com/"],
    ["Guard", "https://usegatepass.com/guard/"],
    ["Trust", "https://usegatepass.com/trust/"],
    ["GitHub", "https://github.com/Swap-neil-spec/gatepass"],
    ["Request access", "https://signup.usegatepass.com/"],
  ];
  for (const [label, href] of links) {
    nav.append(h("a", "", [label], { href }));
  }
  return nav;
}
