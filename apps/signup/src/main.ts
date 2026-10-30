import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { isEmail, type Role } from "./email.js";
import { VERIFY_PROD, resolvePublicUrl } from "./links.js";
import { DESIGN_PARTNER_PLACEHOLDER_URL } from "./partners.js";
import { EARLY_ACCESS } from "./pricing.js";
import { type ActionsPerDay } from "./qualify.js";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusChip } from "../../../packages/ui/src/status.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";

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

const state: {
  role: Role | null;
  email: string;
  company: string;
  useCase: string;
  agentStack: string;
  actionsPerDay: ActionsPerDay | null;
  error: string;
  done: boolean;
  saving: boolean;
  demo: boolean;
} = {
  role: null,
  email: "",
  company: "",
  useCase: "",
  agentStack: "",
  actionsPerDay: null,
  error: "",
  done: false,
  saving: false,
  demo: import.meta.env.GATEPASS_WAITLIST_BANNER === "demo",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

render();
window.addEventListener("hashchange", () => render());

function render(): void {
  const home = location.hostname.endsWith("usegatepass.com") ? "https://usegatepass.com" : "/";
  const brand = h("a", "brand", [h("span", "mark", [sealMark()]), h("span", "brand-lockup", [h("span", "brand-name", ["GatePass"]), h("span", "brand-line", ["Agent Action Receipts"])])], { href: home });
  const glance = onEarlyAccess()
    ? "Early access hypotheses."
    : state.done
      ? "On the list."
      : state.saving
        ? "Saving your place."
        : "Request access.";
  app?.replaceChildren(
    h("header", "topbar", [
      brand,
      h("div", "top-actions", [
        themeToggle(),
        h("span", "status-glance", [glance], { id: "glance-status" }),
      ]),
    ]),
    h("main", "page", onEarlyAccess() ? [earlyAccess()] : [banner(), split(), paths(), kit(), foot()]),
  );
  if (onEarlyAccess()) document.querySelector<HTMLElement>("#early-access h1")?.focus();
  else if (state.done) document.querySelector<HTMLElement>("#access h2")?.focus();
}

function onEarlyAccess(): boolean {
  return location.hash === "#early-access";
}

function split(): HTMLElement {
  return h("div", "split", [h("section", "hero", [intro(), state.done ? success() : form()]), receiptPanel()]);
}

function intro(): HTMLElement {
  return h("div", "", [
    h("p", "kicker", [fromVerify ? "You checked a record" : "Record of Trust"]),
    h("h1", "", [fromVerify ? "Request access to issue your own." : "Request access."]),
    h("p", "lede", ["Receipt everything. Interrupt rarely."]),
    h("p", "mechanism", ["Permit, approve, signed receipt, revoke. A person decides when the call is irreversible."]),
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
    field("Agent stack", agentStackInput(), true),
    actionsPerDay(),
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
    state.agentStack = String(data.get("agentStack") ?? "").trim();
    const problem = formProblem();
    if (problem) {
      state.error = problem;
      state.done = false;
      render();
      const focus = !isEmail(state.email)
        ? "#email"
        : !state.role
          ? "#role-builder"
          : !state.agentStack.trim()
            ? "#agent-stack"
            : "#pace-under_10";
      document.querySelector<HTMLElement>(focus)?.focus();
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

function formProblem(): string {
  if (!isEmail(state.email)) return "Enter a valid email. Nothing was saved.";
  if (!state.role) return "Choose a role. Nothing was saved.";
  if (!state.agentStack.trim()) return "Name the agent stack. Nothing was saved.";
  if (!state.actionsPerDay) return "Choose actions per day. Nothing was saved.";
  return "";
}

function companyInput(): HTMLInputElement {
  const input = el("input", { id: "company", name: "company", type: "text", autocomplete: "organization", maxlength: "80" });
  input.value = state.company;
  input.addEventListener("input", () => {
    state.company = input.value;
  });
  return input;
}

function agentStackInput(): HTMLInputElement {
  const input = el("input", {
    id: "agent-stack",
    name: "agentStack",
    type: "text",
    maxlength: "80",
    placeholder: "What the agent runs on",
    required: "true",
  });
  input.value = state.agentStack;
  input.addEventListener("input", () => {
    state.agentStack = input.value;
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
  const group = h("div", "roles", [], { role: "group", "aria-label": "Role" });
  const legend = h("p", "field-label", ["Role"]);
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

function actionsPerDay(): HTMLElement {
  const group = h("div", "roles", [], { role: "group", "aria-label": "Actions per day" });
  const legend = h("p", "field-label", ["Actions per day"]);
  const options: Array<[ActionsPerDay, string]> = [
    ["under_10", "Under 10"],
    ["10_100", "10 to 100"],
    ["100_1000", "100 to 1,000"],
    ["over_1000", "More than 1,000"],
  ];
  const row = h("div", "role-row");
  for (const [pace, label] of options) {
    const button = el("button", { type: "button", id: `pace-${pace}` });
    button.textContent = label;
    button.setAttribute("aria-pressed", String(state.actionsPerDay === pace));
    button.addEventListener("click", () => {
      state.actionsPerDay = state.actionsPerDay === pace ? null : pace;
      render();
      document.getElementById(`pace-${pace}`)?.focus();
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
      h("h2", "", ["This page is your confirmation."], { tabindex: "-1" }),
      h("p", "", ["A confirmation email is not sent from this host. No mail provider is configured."]),
      h("p", "", ["The sample is a Valid Decision Record. Open it, then try Tampered and Revoked."]),
      h("ol", "next-steps", [
        h("li", "", ["Open the Valid sample. The link is the whole check."]),
        h("li", "", ["Choose Tampered. The facts disappear."]),
        h("li", "", ["Choose Revoked. The signature holds. The authority does not."]),
      ]),
      h("p", "", [
        state.demo
          ? "Demo mode. This host does not keep the address after it restarts."
          : "This address is kept for access only. No newsletter. No count is published.",
      ]),
      h("div", "actions", [
        h("a", "btn btn-primary", ["Check the Valid sample"], { href: sampleHref() }),
        h("a", "btn btn-secondary", ["Early access hypotheses"], { href: "#early-access" }),
        designPartnerLink(),
      ]),
      h("p", "skip", [EARLY_ACCESS.placeholder]),
    ],
    { id: "access", role: "status" },
  );
}

function designPartnerLink(): HTMLElement {
  return h("a", "btn btn-secondary", ["Book a design partner slot"], {
    href: DESIGN_PARTNER_PLACEHOLDER_URL,
    rel: "nofollow noopener noreferrer",
  });
}

function earlyAccess(): HTMLElement {
  const back = `${location.pathname}${location.search}`;
  return h("section", "early", [
    h("p", "kicker", [EARLY_ACCESS.kicker]),
    h("h1", "", [EARLY_ACCESS.title], { tabindex: "-1" }),
    h("p", "lede", [EARLY_ACCESS.lede]),
    h("div", "tiers", EARLY_ACCESS.tiers.map((tier) => tierCard(tier.name, tier.price, tier.detail))),
    h("p", "", [EARLY_ACCESS.partner]),
    h("p", "", [EARLY_ACCESS.recordkeeping]),
    h("div", "actions", [
      h("a", "btn btn-primary", ["Request access"], { href: "#access" }),
      designPartnerLink(),
      h("a", "btn btn-secondary", ["Back"], { href: back }),
    ]),
    h("p", "skip", [EARLY_ACCESS.placeholder]),
  ], { id: "early-access" });
}

function tierCard(name: string, price: string, detail: string): HTMLElement {
  return h("article", "card tier", [
    h("p", "kicker", ["Hypothesis"]),
    h("h2", "", [name]),
    h("p", "figure", [price]),
    h("p", "", [detail]),
  ]);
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
    h("p", "aside-note", ["Synthetic sample. Public demo key. Nothing here was sent."]),
    h("ul", "ticks", [
      h("li", "", ["Anyone can verify the signature."]),
      h("li", "", ["A changed argument fails the check."]),
      h("li", "", ["Revoked means the authority no longer stands."]),
    ]),
  ]);
}

function banner(): HTMLElement {
  if (!state.demo || state.done) return h("div", "");
  return h("p", "demo-banner", ["Demo mode. Addresses on this host are not kept after the server restarts."]);
}

function paths(): HTMLElement {
  return h("section", "paths", [
    pathCard("Check a record first", "Valid, then Tampered, then Revoked. No account.", sampleHref(), "Open the sample"),
    pathCard("Run the kit", "Permit, approve, and a signed receipt from the source you already have.", "#kit", "See the commands"),
    pathCard("The rule", "Reads and drafts leave a receipt. Money, delete, and an external send stop for a person.", "#access", "Back to the form"),
    pathCard("Early access", "Free, Team, and Business are hypotheses. Nothing is for sale here.", "#early-access", "See the hypotheses"),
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
    h("p", "", ["No live clearing connection. The firm stays responsible. Demo signing keys are public fixtures. Not a certification."]),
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
        product: "gatepass",
        agentStack: state.agentStack,
        actionsPerDay: state.actionsPerDay,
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
    state.demo = state.demo || payload.retention === "demo";
    state.done = true;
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
