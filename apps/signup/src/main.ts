import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";

type Role = "builder" | "operator" | "investor";

const state: { role: Role | null; error: string; done: boolean } = {
  role: null,
  error: "",
  done: false,
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

render();

function render(): void {
  app?.replaceChildren(
    h("header", "topbar", [
      h("div", "brand", [h("span", "mark", ["GP"]), h("span", "brand-name", ["GatePass"])]),
      h("a", "btn btn-ghost", ["Request access"], { href: "#access" }),
    ]),
    h("main", "page", [hero(), proof(), foot()]),
  );
}

function hero(): HTMLElement {
  const section = h("section", "hero", [
    h("p", "kicker", ["Early access"]),
    h("h1", "", ["The license layer for AI agents that touch money and records."]),
    h("p", "lede", ["Permit, approve, signed receipt, revoke. Human-bound. Deny by default."]),
  ]);
  section.append(state.done ? success() : form());
  return section;
}

function form(): HTMLFormElement {
  const node = document.createElement("form");
  node.className = "access";
  node.id = "access";
  node.append(roles(), emailRow(), h("p", "field-error", [state.error], { role: "alert" }));
  node.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(node);
    const email = String(data.get("email") ?? "").trim();
    if (!isEmail(email)) {
      state.error = "Enter a valid email.";
      state.done = false;
      render();
      document.querySelector<HTMLInputElement>("#email")?.focus();
      return;
    }
    state.error = "";
    state.done = true;
    render();
  });
  return node;
}

function roles(): HTMLElement {
  const group = h("div", "roles", [], { role: "group", "aria-label": "I am a" });
  const options: Array<[Role, string]> = [
    ["builder", "Builder"],
    ["operator", "Operator"],
    ["investor", "Investor"],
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
  });
  if (state.error) input.setAttribute("aria-invalid", "true");
  const submit = el("button", { type: "submit", class: "btn btn-primary" });
  submit.textContent = "Request access";
  return h("div", "email-row", [input, submit]);
}

function success(): HTMLElement {
  return h(
    "div",
    "card success",
    [
      h("p", "kicker", ["Early access"]),
      h("h2", "", ["You're on the list."]),
      h("p", "", ["This address is kept for early access only. No newsletter."]),
    ],
    { id: "access", role: "status" },
  );
}

function proof(): HTMLElement {
  return h("section", "proof", [
    fact("23 forbidden-action cases, 0 unsafe", "Synthetic Tier eval. Not a customer count."),
    fact("ed25519 receipts", "A counterparty can check a signature without an account."),
    fact("Shadow desk", "Approved status is logged as would-have-sent. Nothing is delivered."),
  ]);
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

export function isEmail(value: string): boolean {
  if (value.length < 6 || value.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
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
