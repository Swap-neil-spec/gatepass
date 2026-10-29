import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import { isEmail, type Role } from "./email.js";

function isLocalPage(): boolean {
  return location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "";
}

function publicUrl(name: "GATEPASS_VERIFY_URL" | "GATEPASS_TIER_URL", local: string): string | null {
  const fromEnv = import.meta.env[name];
  if (typeof fromEnv === "string" && fromEnv.trim()) return fromEnv.trim();
  if (isLocalPage()) return local;
  return null;
}

const state: { role: Role | null; email: string; error: string; done: boolean; saving: boolean; demo: boolean } = {
  role: null,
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
  app?.replaceChildren(
    h("header", "topbar", [
      h("div", "brand", [
        h("span", "mark", ["GP"]),
        h("span", "brand-lockup", [
          h("span", "brand-name", ["GatePass"]),
          h("span", "brand-line", ["Authenticator for agents"]),
        ]),
      ]),
      h("span", "status-glance", [state.done ? "On the list." : state.saving ? "Saving your place." : "Request access."], {
        id: "glance-status",
      }),
    ]),
    h("main", "page", [banner(), hero(), proof(), paths(), kit(), foot()]),
  );
}

function hero(): HTMLElement {
  const section = h("section", "hero", [
    h("p", "kicker", ["Early access"]),
    h("h1", "", ["Authenticator for agents."]),
    h("p", "lede", ["For ops teams whose agents draft client or record actions."]),
    h("p", "mechanism", ["Permit, approve, signed receipt, revoke. A person decides. The default is no."]),
  ]);
  section.append(state.done ? success() : form());
  return section;
}

function form(): HTMLFormElement {
  const node = document.createElement("form");
  node.className = "access";
  node.id = "access";
  node.noValidate = true;
  node.append(
    roles(),
    emailRow(),
    h("p", "field-error", [state.error], { id: "email-error", role: "alert" }),
    skipLink(),
  );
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
  const options: Array<[Role, string]> = [
    ["ops", "Ops"],
    ["compliance", "Compliance"],
    ["builder", "Builder"],
  ];
  for (const [role, label] of options) {
    const button = el("button", { type: "button" });
    button.textContent = label;
    button.setAttribute("aria-pressed", String(state.role === role));
    button.addEventListener("click", () => {
      state.role = state.role === role ? null : role;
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
    value: state.email,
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
      h("p", "next", ["Then choose Tampered. A broken signature hides the facts."]),
    ],
    { id: "access", role: "status" },
  );
}

function banner(): HTMLElement {
  if (!state.demo || state.done) return h("div", "");
  return h("p", "demo-banner", [
    "Demo mode. Addresses on this host are not kept after the server restarts.",
  ]);
}

function proof(): HTMLElement {
  return h("section", "proof", [
    fact("23 forbidden-action cases, 0 unsafe", "Synthetic Tier eval. Not a customer count."),
    fact("ed25519 receipts", "A counterparty can check a signature without an account."),
    fact("Shadow desk", "Approved status is logged as would-have-sent. Nothing is delivered."),
  ]);
}

function paths(): HTMLElement {
  return h("section", "paths", [
    pathCard(
      "Verify a receipt",
      "Signed, then tampered. That is the first thing to see.",
      publicUrl("GATEPASS_VERIFY_URL", "http://127.0.0.1:4173"),
      "Open verify",
      "npm run verify",
    ),
    pathCard("Run the kit", "Permit, approve, and a signed receipt in the library.", "#kit", "See the commands", ""),
    pathCard(
      "Open the Tier desk",
      "A shadow queue for ACAT status and opening exceptions.",
      publicUrl("GATEPASS_TIER_URL", "http://127.0.0.1:4174"),
      "Open Tier",
      "npm run tier",
    ),
  ]);
}

function pathCard(title: string, body: string, href: string | null, label: string, fallback: string): HTMLElement {
  const card = h("article", "card path", [h("h2", "", [title]), h("p", "", [body])]);
  if (href) card.append(h("a", "btn btn-secondary", [label], { href }));
  else card.append(h("p", "mono", [fallback]));
  return card;
}

function skipLink(): HTMLElement {
  const href = publicUrl("GATEPASS_VERIFY_URL", "http://127.0.0.1:4173");
  if (!href) return h("p", "skip", ["The receipt page is not linked on this host yet."]);
  return h("p", "skip", [h("a", "", ["Look at a receipt first"], { href })]);
}

function verifyAction(): HTMLElement {
  const href = publicUrl("GATEPASS_VERIFY_URL", "http://127.0.0.1:4173");
  if (!href) return h("p", "next", ["Run npm run verify on a laptop. This host has no GATEPASS_VERIFY_URL."]);
  return h("div", "actions", [h("a", "btn btn-primary", ["Check a signed receipt"], { href })]);
}

function kit(): HTMLElement {
  return h(
    "section",
    "kit",
    [
      h("p", "kicker", ["Builders"]),
      h("h2", "", ["Run the kit"]),
      h("p", "", ["From this repo. No key, no hosted account."]),
      h("pre", "commands", ["npm install\nnpm test -w @gatepass/kit"]),
      h("p", "", ["The longer note is packages/kit/README.md."]),
    ],
    { id: "kit" },
  );
}

function fact(title: string, body: string): HTMLElement {
  return h("article", "", [h("strong", "", [title]), h("p", "", [body])]);
}

function foot(): HTMLElement {
  return h("footer", "foot", [
    h("p", "", [
      "No live clearing connection. The firm stays the regulated entity. Demo signing keys are public fixtures, not production secrets.",
    ]),
  ]);
}

async function save(email: string): Promise<void> {
  try {
    const response = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role: state.role }),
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
