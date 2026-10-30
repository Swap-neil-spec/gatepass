import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { isEmail, type Role } from "./email.js";
import { VERIFY_PROD, resolvePublicUrl } from "./links.js";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";
import { track } from "./track.js";

initTheme();

function publicUrl(name: "GATEPASS_VERIFY_URL" | "GATEPASS_TIER_URL", local: string, prodDefault?: string): string | null {
  return resolvePublicUrl({
    configured: import.meta.env[name],
    hostname: location.hostname,
    local,
    prodDefault,
  });
}

const fromVerify = new URLSearchParams(location.search).get("from") === "verify";
const intentParam = new URLSearchParams(location.search).get("intent");
const intent = intentParam === "issue" || intentParam === "revoke" || intentParam === "approve" ? intentParam : "";

const state: {
  role: Role | null;
  email: string;
  company: string;
  useCase: string;
  error: string;
  done: boolean;
  saving: boolean;
  ephemeral: boolean;
} = {
  role: null,
  email: "",
  company: "",
  useCase: "",
  error: "",
  done: false,
  saving: false,
  ephemeral: import.meta.env.GATEPASS_WAITLIST_BANNER === "demo",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

render();

function render(): void {
  const home = location.hostname.endsWith("usegatepass.com") ? "https://usegatepass.com" : "/";
  const brand = h("a", "brand", [h("span", "mark", [sealMark()]), h("span", "brand-lockup", [h("span", "brand-name", ["GatePass"]), h("span", "brand-line", ["Agent Action Receipts"])])], { href: home });
  app?.replaceChildren(
    h("header", "topbar", [
      brand,
      h("div", "top-actions", [
        themeToggle(),
        h("span", "status-glance", [state.done ? "On the list." : state.saving ? "Saving your place." : "Request access."], { id: "glance-status" }),
      ]),
    ]),
    h("main", "page", [banner(), split(), paths(), kit(), foot()]),
  );
  if (state.done) document.querySelector<HTMLElement>("#access h2")?.focus();
}

function split(): HTMLElement {
  return h("div", "split", [h("section", "hero", [intro(), state.done ? success() : form()]), receiptPanel()]);
}

function intentLine(kind: "issue" | "revoke" | "approve"): string {
  if (kind === "issue") return "You asked about hosted issuing.";
  if (kind === "revoke") return "You asked about revoke and retention.";
  return "You asked about approvals.";
}

function intro(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", [fromVerify ? "You checked a record" : "Record of Trust"]),
    h("h1", "", [fromVerify ? "Request access to issue your own." : "Request access."]),
    h("p", "lede", ["Receipt everything. Interrupt rarely."]),
    h("p", "mechanism", ["Permit, approve, signed receipt, revoke. A person decides when the call is irreversible."]),
    intent ? h("p", "mechanism", [intentLine(intent)]) : "",
  ]);
}

function form(): HTMLFormElement {
  const node = document.createElement("form");
  node.className = "access";
  node.id = "access";
  node.noValidate = true;
  node.setAttribute("aria-busy", String(state.saving));
  node.append(
    field("Email", emailInput(), true),
    field("Company", companyInput(), false),
    roles(),
    field("What should the receipt cover?", useCaseInput(), false),
    h("p", "field-error", [state.error], { id: "email-error", role: "alert" }),
    submitRow(),
    skipLink(),
  );
  node.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(node);
    state.email = String(data.get("email") ?? "").trim();
    state.company = String(data.get("company") ?? "").trim();
    state.useCase = String(data.get("useCase") ?? "").trim();
    if (!state.useCase && intent) state.useCase = intentLine(intent);
    if (!isEmail(state.email)) {
      state.error = "Enter a valid email. Nothing was saved.";
      state.done = false;
      render();
      document.querySelector<HTMLInputElement>("#email")?.focus();
      return;
    }
    state.error = "";
    state.saving = true;
    render();
    void save(state.email);
  });
  return node;
}

function field(label: string, control: HTMLElement, required: boolean): HTMLElement {
  const id = control.id;
  const node = h("label", "field-label", [required ? label : `${label} · optional`]);
  node.setAttribute("for", id);
  return h("div", "field-block", [node, control]);
}

function emailInput(): HTMLInputElement {
  const input = el("input", {
    id: "email",
    name: "email",
    type: "email",
    autocomplete: "email",
    inputmode: "email",
    placeholder: "you@firm.com",
    required: "true",
    "aria-describedby": "email-error",
  });
  input.value = state.email;
  if (state.error) input.setAttribute("aria-invalid", "true");
  input.addEventListener("input", () => {
    state.email = input.value;
  });
  return input;
}

function companyInput(): HTMLInputElement {
  const input = el("input", { id: "company", name: "company", type: "text", autocomplete: "organization", maxlength: "80" });
  input.value = state.company;
  input.addEventListener("input", () => {
    state.company = input.value;
  });
  return input;
}

function useCaseInput(): HTMLTextAreaElement {
  const input = document.createElement("textarea");
  input.id = "use-case";
  input.name = "useCase";
  input.maxLength = 240;
  input.rows = 3;
  input.value = state.useCase;
  input.placeholder = "The agent action you want a receipt for.";
  input.addEventListener("input", () => {
    state.useCase = input.value;
  });
  return input;
}

function roles(): HTMLElement {
  const group = h("div", "roles", [], { role: "group", "aria-label": "I work on" });
  const legend = h("p", "field-label", ["I work on"]);
  const options: Array<[Role, string]> = [
    ["builder", "Agent builder"],
    ["compliance", "Security & compliance"],
    ["finance", "Finance"],
    ["other", "Other"],
  ];
  const row = h("div", "role-row");
  for (const [role, label] of options) {
    const button = el("button", { type: "button", id: `role-${role}` });
    button.textContent = label;
    button.setAttribute("aria-pressed", String(state.role === role));
    button.addEventListener("click", () => {
      state.role = state.role === role ? null : role;
      render();
      document.getElementById(`role-${role}`)?.focus();
    });
    row.append(button);
  }
  group.append(legend, row);
  return group;
}

function submitRow(): HTMLElement {
  const submit = el("button", { type: "submit", class: "btn btn-primary" });
  submit.textContent = state.saving ? "Saving your place" : "Request access";
  if (state.saving) submit.disabled = true;
  return h("div", "email-row", [submit]);
}

function success(): HTMLElement {
  return h(
    "div",
    "card success",
    [
      h("p", "kicker", ["You're on the list"]),
      h("h2", "", ["Check a record next."], { tabindex: "-1" }),
      h("p", "", ["The sample is a Valid Decision Record. Open it, then try Tampered and Revoked."]),
      h("ol", "next-steps", [
        h("li", "", ["Open the Valid sample. The link is the whole check."]),
        h("li", "", ["Choose Tampered. The facts disappear."]),
        h("li", "", ["Choose Revoked. The signature holds. The authority does not."]),
      ]),
      h("p", "", [
        state.ephemeral
          ? "This host does not keep the address after it restarts."
          : "This address is kept for access only. No newsletter. No count is published.",
      ]),
      h("div", "actions", [h("a", "btn btn-primary", ["Check the Valid sample"], { href: sampleHref() })]),
    ],
    { id: "access", role: "status" },
  );
}

function sampleHref(): string {
  const base = publicUrl("GATEPASS_VERIFY_URL", "http://127.0.0.1:4173", VERIFY_PROD) ?? VERIFY_PROD;
  const hash = GOLDEN_VERIFY_URL.slice(GOLDEN_VERIFY_URL.indexOf("#"));
  return `${base.replace(/\/$/, "")}/${hash}`;
}

function receiptPanel(): HTMLElement {
  return h("aside", "ink-panel receipt-aside", [
    h("p", "kicker", ["Sample receipt"]),
    statusChip("Valid"),
    h("p", "mono", ["dr_sample_acat"]),
    h("p", "", ["ACAT-1182 · send_status"]),
    h("p", "", ["Approver J. Rivera, Ops"]),
    h("p", "aside-note", ["Synthetic sample. Public signing key. Nothing here was sent."]),
    h("ul", "ticks", [
      h("li", "", ["Anyone can verify the signature."]),
      h("li", "", ["A changed argument fails the check."]),
      h("li", "", ["Revoked means the authority no longer stands."]),
    ]),
  ]);
}

function banner(): HTMLElement {
  if (!state.ephemeral || state.done) return h("div", "");
  return h("p", "host-note", ["This host does not keep addresses after it restarts."]);
}

function paths(): HTMLElement {
  return h("section", "paths", [
    pathCard("Check a record first", "Valid, then Tampered, then Revoked. No account.", sampleHref(), "Open the sample"),
    pathCard("Run the kit", "Permit, approve, and a signed receipt from the source you already have.", "#kit", "See the commands"),
    pathCard("The rule", "Reads and drafts leave a receipt. Money, delete, and an external send stop for a person.", "#access", "Back to the form"),
  ]);
}

function pathCard(title: string, body: string, href: string, label: string): HTMLElement {
  return h("article", "card path", [h("h2", "", [title]), h("p", "", [body]), h("a", "btn btn-secondary", [label], { href })]);
}

function skipLink(): HTMLElement {
  return h("p", "skip", [h("a", "", ["Look at the Valid sample first"], { href: sampleHref() })]);
}

function kit(): HTMLElement {
  return h(
    "section",
    "kit",
    [
      h("p", "kicker", ["Builders"]),
      h("h2", "", ["Run the kit"]),
      h("p", "", ["From a checkout of the source. No hosted account."]),
      h("pre", "commands", ["npm install\nnpm test -w @gatepass/kit"]),
    ],
    { id: "kit" },
  );
}

function foot(): HTMLElement {
  return h("footer", "foot", [
    h("p", "", ["No live clearing connection. The firm stays responsible. Signing keys on the sample are public fixtures. Not a certification."]),
  ]);
}

async function save(email: string): Promise<void> {
  try {
    const response = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        role: state.role,
        company: state.company,
        useCase: state.useCase,
      }),
    });
    const payload = (await response.json()) as { error?: string; retention?: string };
    state.saving = false;
    if (!response.ok) {
      state.error = payload.error === "Enter a valid email." ? "Enter a valid email. Nothing was saved." : payload.error || "Could not save that just now. Try again.";
      state.done = false;
      render();
      document.querySelector<HTMLInputElement>("#email")?.focus();
      return;
    }
    state.error = "";
    state.ephemeral = state.ephemeral || payload.retention === "demo";
    state.done = true;
    track("signup_submit");
    render();
  } catch {
    state.saving = false;
    state.error = "Could not save that just now. Try again.";
    state.done = false;
    render();
    document.querySelector<HTMLInputElement>("#email")?.focus();
  }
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
