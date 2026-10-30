import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";
import { isEmail, type Role } from "./email.js";

initTheme();

type Choice = Role | "other" | null;

function isLocalPage(): boolean {
  return location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "";
}

function onApex(): boolean {
  return document.querySelector('meta[name="gatepass-site"]')?.getAttribute("content") === "apex";
}

function publicUrl(name: "GATEPASS_VERIFY_URL" | "GATEPASS_TIER_URL", local: string): string | null {
  const fromEnv = import.meta.env[name];
  if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim();
  if (isLocalPage()) return local;
  return null;
}

function verifyHref(): string | null {
  if (onApex()) return "https://verify.usegatepass.com";
  return publicUrl("GATEPASS_VERIFY_URL", "http://127.0.0.1:4173");
}

const state: { choice: Choice; email: string; error: string; done: boolean; saving: boolean; demo: boolean } = {
  choice: null,
  email: "",
  error: "",
  done: false,
  saving: false,
  demo: import.meta.env.GATEPASS_WAITLIST_BANNER === "demo",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

render();

function render(): void {
  app?.replaceChildren(topbar(), h("main", "page", [banner(), split(), foot()]));
}

function topbar(): HTMLElement {
  const brandKids = [h("span", "mark", [sealMark()]), h("span", "brand-name", ["GatePass"])];
  const brand = onApex()
    ? h("a", "brand", brandKids, { href: "/" })
    : h("div", "brand", brandKids);
  const nav = h("nav", "nav", []);
  if (onApex()) {
    nav.append(
      h("a", "", ["Verify"], { href: "https://verify.usegatepass.com" }),
      h("a", "", ["Mars"], { href: "/mars/" }),
    );
  }
  return h("header", "topbar site-top", [brand, nav, themeToggle()]);
}

function split(): HTMLElement {
  return h("div", "split", [state.done ? success() : intro(), panel()]);
}

function intro(): HTMLElement {
  const section = h("section", "hero", [
    h("p", "kicker", ["Early access"]),
    h("h1", "", ["Request access."]),
    h("p", "lede", ["A signed receipt for agent actions. No queue size is shown."]),
    h("p", "mechanism", ["Permit, approve, receipt, revoke. The list is for a reply, not a newsletter."]),
  ]);
  section.append(form());
  return section;
}

function success(): HTMLElement {
  return h(
    "div",
    "card success",
    [
      h("p", "kicker", ["Early access"]),
      h("h2", "", ["You're on the list."]),
      h("p", "", ["Next: check a signed receipt. Then open Tampered and watch the facts disappear."]),
      h("p", "", [
        state.demo
          ? "Demo mode. This host does not keep the address after it restarts."
          : "This address is kept for early access only. No newsletter.",
      ]),
      verifyAction(),
    ],
    { id: "access", role: "status" },
  );
}

function form(): HTMLFormElement {
  const node = document.createElement("form");
  node.className = "access";
  node.id = "access";
  node.noValidate = true;
  node.append(roles(), emailRow(), h("p", "field-error", [state.error], { id: "email-error", role: "alert" }));
  node.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(node);
    const email = String(data.get("email") ?? "").trim();
    state.email = email;
    if (!isEmail(email)) {
      state.error = "Enter a valid email. Nothing was saved.";
      state.done = false;
      render();
      document.querySelector<HTMLInputElement>("#email")?.focus();
      return;
    }
    state.error = "";
    state.saving = true;
    render();
    void save(email);
  });
  return node;
}

function roles(): HTMLElement {
  const group = h("div", "roles", [], { role: "group", "aria-label": "I am a" });
  const options: Array<[Choice, string]> = [
    ["builder", "Agent builder"],
    ["compliance", "Security & compliance"],
    ["finance", "Finance"],
    ["other", "Other"],
  ];
  for (const [choice, label] of options) {
    const button = el("button", { type: "button" });
    button.textContent = label;
    button.setAttribute("aria-pressed", String(state.choice === choice));
    button.addEventListener("click", () => {
      state.choice = state.choice === choice ? null : choice;
      render();
    });
    group.append(button);
  }
  return group;
}

function emailRow(): HTMLElement {
  const input = el("input", {
    id: "email",
    name: "email",
    type: "email",
    autocomplete: "email",
    placeholder: "you@firm.com",
    "aria-label": "Email",
    "aria-describedby": "email-error",
    required: "true",
  });
  input.value = state.email;
  input.addEventListener("input", () => {
    state.email = input.value;
  });
  if (state.error) input.setAttribute("aria-invalid", "true");
  const submit = el("button", { type: "submit", class: "btn btn-primary" });
  submit.textContent = state.saving ? "Saving your place" : "Request access";
  if (state.saving) submit.disabled = true;
  return h("div", "email-row", [input, submit]);
}

function panel(): HTMLElement {
  const checks = ["Anyone can check the signature, with no account.", "A changed argument reads Tampered. Facts stay hidden.", "Revoke stays on the record."];
  const list = h("ul", "checks", checks.map((line) => h("li", "", [line])));
  const href = verifyHref();
  const link = href ? h("a", "", ["Check a signed receipt"], { href }) : h("p", "", ["Run npm run verify on a laptop."]);
  return h("aside", "ink-panel sample-panel", [
    h("p", "kicker", ["Synthetic sample"]),
    statusChip("Valid"),
    h("p", "sample-id", ["dr_sample_acat"]),
    h("p", "sample-line", ["Case ACAT-1182 · Demo BD · public demo key"]),
    h("p", "sample-line", ["This panel is the shape of a record. The live check is the verify page."]),
    list,
    link,
  ]);
}

function banner(): HTMLElement {
  if (!state.demo || state.done) return h("div", "");
  return h("p", "demo-banner", ["Demo mode. Addresses on this host are not kept after the server restarts."]);
}

function verifyAction(): HTMLElement {
  const href = verifyHref();
  if (!href) return h("p", "next", ["Run npm run verify on a laptop. This host has no GATEPASS_VERIFY_URL."]);
  return h("div", "actions", [h("a", "btn btn-primary", ["Check a signed receipt"], { href })]);
}

function foot(): HTMLElement {
  return h("footer", "foot", [
    h("p", "", [
      "Demo uses synthetic findings and sample Decision Records. No production systems are changed. Not a certification. Demo signing keys are public fixtures.",
    ]),
  ]);
}

async function save(email: string): Promise<void> {
  try {
    const role = state.choice === "other" ? null : state.choice;
    const response = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const payload = (await response.json()) as { error?: string; retention?: string };
    state.saving = false;
    if (!response.ok) {
      state.error = payload.error === "Enter a valid email." ? "Enter a valid email. Nothing was saved." : payload.error || "Could not save that just now. Try again.";
      state.done = false;
      render();
      return;
    }
    state.error = "";
    state.demo = state.demo || payload.retention === "demo";
    state.done = true;
    render();
    document.querySelector("#access h2")?.scrollIntoView({ block: "nearest" });
  } catch {
    state.saving = false;
    state.error = "Could not save that just now.";
    state.done = false;
    render();
  }
}

function h(
  tag: string,
  className: string,
  children: Array<Node | string> = [],
  attrs: Record<string, string> = {},
): HTMLElement {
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
