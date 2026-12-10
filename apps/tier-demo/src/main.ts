import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import tierPolicy from "../../../packages/kit/policy/tier.json";
import playbookJson from "../../../packages/kit/policy/playbook-tier.json";
import {
  canonical,
  createGateway,
  demoPrivateKey,
  digest,
  issueDecisionRecord,
  type DecisionRecordDoc,
  type Receipt,
  type Revocation,
} from "@gatepass/kit";
import { askUrl, caseFromAsk, decodeAsk, parseAsk, type Ask } from "./ask.js";
import { QUEUE, type QueueCase } from "./cases.js";
import { renderSummary, runEval } from "./eval-core.js";
import {
  revokeDrafter,
  reviewAction,
  TIER_NOW,
  type AuditEntry,
  type ReviewResult,
} from "./runner.js";

const PLAYBOOK_ID = "pb_sample_desk_ops";
const PLAYBOOK_NAME = "Sample desk ops";
const STUB_FLAG = new URLSearchParams(location.search).get("presence") === "stub";
const HIGH_TOOLS = new Set(
  (playbookJson as { tools: Array<{ name: string; risk: string }> }).tools.filter((tool) => tool.risk === "high").map((tool) => tool.name),
);
const desk = createGateway({ policy: tierPolicy, playbook: playbookJson });
desk.assignPlaybook("drafter-02", PLAYBOOK_ID);

interface LogRow {
  audit: AuditEntry;
  receipt: Receipt | null;
  agentId: string;
  playbookId: string;
  playbookName: string;
  decisionRecordId: string | null;
  decision: DecisionRecordDoc | null;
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
  agentFilter: string;
  playbookFilter: string;
  assignAgent: string;
  evalText: string;
  dialog: "revoke" | "close" | null;
  head: DecisionRecordDoc | null;
  palette: boolean;
  jump: string;
  presenceAck: boolean;
  webauthnOk: boolean;
  inviteOpen: boolean;
  inviteCase: string;
  inviteNote: string;
} = {
  selected: QUEUE[0]?.id ?? "",
  confirmed: false,
  revoked: false,
  revocations: [],
  log: [],
  last: null,
  filter: "open",
  agentFilter: "all",
  playbookFilter: "all",
  assignAgent: "drafter-03",
  evalText: "",
  dialog: null,
  head: null,
  palette: false,
  jump: "",
  presenceAck: false,
  webauthnOk: false,
  inviteOpen: false,
  inviteCase: "ACAT-9001",
  inviteNote: "Please approve this status.",
};

const asks: QueueCase[] = [];

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (state.dialog || state.palette)) {
    state.dialog = null;
    state.palette = false;
    render();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    state.palette = !state.palette;
    state.jump = "";
    render();
  }
});

window.addEventListener("hashchange", () => {
  const ask = decodeAsk(location.hash);
  if (ask) acceptAsk(ask);
});
const opened = decodeAsk(location.hash);
if (opened) acceptAsk(opened);
else render();

function render(): void {
  if (!app) return;
  const visible = visibleCases();
  const current = allCases().find((item) => item.id === state.selected) ?? visible[0] ?? null;
  if (current) state.selected = current.id;
  app.replaceChildren(topbar(), h("div", "desk", [queuePane(visible), workPane(current, visible)]));
  if (state.dialog) app.append(dialog());
  if (state.palette) app.append(jumpPalette(visible));
  if (state.head) {
    app.append(h("script", "", [JSON.stringify(state.head)], { id: "latest-decision-record-json", type: "application/json" }));
  }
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
    h("span", "status-glance", [inboxGlance()], { id: "glance-status" }),
    h("span", "pill pill-shadow", ["Shadow"]),
  ]);
}

function queuePane(visible: QueueCase[]): HTMLElement {
  const pane = h("section", "queue", [
    h("div", "queue-head", [
      h("h2", "", ["Inbox"]),
      h("div", "filters", [filterButton("Open", "open"), filterButton("All", "all")]),
    ]),
  ]);
  const list = h("div", "qlist", [], { role: "listbox", "aria-label": "Cases" });
  if (visible.length === 0) {
    list.append(
      h("div", "empty", [
        h("h2", "", ["Inbox clear."]),
        h("p", "", ["Nothing needs a person. Open All to read decisions already logged. A yes is would have sent."]),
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
      h("span", "q-foot", [`${item.caseRef} · ${item.agent} · ${PLAYBOOK_NAME} · ${riskWord(item)} risk`]),
    );
    row.addEventListener("click", () => {
      state.selected = item.id;
      state.confirmed = false;
      state.last = null;
      state.presenceAck = false;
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
        h("p", "", ["Pick a draft. Approve or deny is the decision. The desk is a sample."]),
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
  const exact = h("div", "exact-args", [], { tabindex: "0", role: "region", "aria-label": "Exact arguments" });
  exact.append(h("p", "draft-label", ["Exact arguments"]), h("pre", "draft", [canonical(args)]));
  const primary = h("div", "decision-primary", [
    h("p", "section-label", [`${riskWord(item)} risk`]),
    h("h1", "", [item.title]),
    h("p", "mono challenge-id", [`${item.agent} · ${PLAYBOOK_NAME} · ${item.caseRef}`]),
    h("p", "summary", [item.summary]),
    h("p", "impact", [item.whatChanges]),
    exact,
  ]);
  const approve = action("Approve", "btn btn-primary", () => decide(item, "approve"));
  const deny = action("Deny", "btn btn-secondary", () => run(item, "deny", "deny"));
  const escalate = action(
    item.kind === "advice" ? "Send to review" : "Hold for a person",
    item.kind === "advice" ? "btn btn-primary" : "btn btn-secondary",
    () => run(item, item.kind === "advice" ? "approve" : "deny", "escalate"),
  );
  const timeout = action("Let it time out", "btn btn-ghost", () => run(item, "timeout", "timeout"));
  deny.className = "btn btn-danger";
  const side = h("div", "decision-side", [
    h("div", "challenge-actions", [approve, deny], { role: "group", "aria-label": "Decision" }),
    h("div", "actions quiet-actions", [escalate, timeout]),
  ]);
  const block = h("div", "", [h("div", "decision-layout", [primary, side])]);
  const doc = docFor(item.caseRef);
  if (doc) block.append(recordCard(doc));
  if (doc && approvedHere(item.caseRef)) block.append(invitePanel());
  block.append(timeline(item));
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
        h("small", "", ["A flag on this page. Not a live clearing message."]),
      ]),
    );
    block.append(label);
  }
  if (HIGH_TOOLS.has(item.tool)) block.append(presencePanel());
  if (state.revoked) {
    block.append(alertBox("revoked", "Revoked", "drafter-02 no longer has authority. Later calls are denied."));
  }
  if (state.last && state.last.review.audit.caseRef === item.caseRef) block.append(decisionAlert(state.last));
  const details = el("details", { class: "challenge-details" });
  const summary = document.createElement("summary");
  summary.textContent = "Details";
  details.append(summary);
  details.append(
    h("div", "call", [
      h("div", "meta", [
        pair("Agent", item.agent),
        pair("Playbook", PLAYBOOK_NAME),
        pair("Tool", item.tool),
        pair("Limit", item.irreversible),
      ]),
    ]),
    assignPanel(),
  );
  block.append(details);
  return block;
}

function presencePanel(): HTMLElement {
  const panel = h("section", "presence", [], {
    "aria-label": "Presence",
    "data-presence-state": state.webauthnOk ? "webauthn_local" : state.presenceAck ? "passkey_stub" : "missing",
  });
  panel.append(
    h("p", "section-label", ["Presence"]),
    h("p", "presence-note", [
      "This shows a person was at this browser. It does not show they were allowed to approve. The playbook and the Decision Record do that. It is not a passkey product and not HAPS.",
    ]),
  );
  if (state.webauthnOk) {
    panel.append(h("p", "presence-note", ["webauthn_local. This browser created a credential and signed a challenge."]));
  } else if (!rpHostOk()) {
    panel.append(
      h("p", "presence-note", [
        "This address cannot be a relying party. Open http://localhost:4174. An IP address such as 127.0.0.1 will not complete the ceremony. Nothing is sent.",
      ]),
    );
  } else {
    panel.append(
      h("p", "presence-note", ["webauthn_local. The record uses that label only after this browser returns a credential and a signature."]),
      action("Prove presence", "btn btn-secondary", () => {
        void runWebAuthn();
      }, "presence-webauthn"),
    );
  }
  if (STUB_FLAG) {
    const label = h("label", "check");
    const box = el("input", { id: "presence-stub", type: "checkbox" });
    box.checked = state.presenceAck;
    box.addEventListener("change", () => {
      state.presenceAck = box.checked;
    });
    label.append(
      box,
      h("span", "", [
        "Demo only. passkey_stub.",
        h("small", "", ["This URL asked for the checkbox. Software can set it. It does not call an authenticator."]),
      ]),
    );
    panel.append(label);
  }
  return panel;
}

function rpHostOk(): boolean {
  return location.hostname === "localhost";
}

async function runWebAuthn(): Promise<void> {
  if (!rpHostOk()) {
    state.webauthnOk = false;
    toast("Open http://localhost:4174. An IP address cannot host this ceremony. Nothing was sent.");
    return;
  }
  if (!window.PublicKeyCredential) {
    state.webauthnOk = false;
    toast("This browser has no WebAuthn. Nothing was sent.");
    return;
  }
  try {
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const created = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { id: "localhost", name: "GatePass demo" },
        user: { id: userId, name: "ops@demo.local", displayName: "Ops desk" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        timeout: 60_000,
        attestation: "none",
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      },
    });
    if (!created || created.type !== "public-key") {
      state.webauthnOk = false;
      toast("No credential came back. Nothing was sent.");
      return;
    }
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: "localhost",
        allowCredentials: [{ type: "public-key", id: (created as PublicKeyCredential).rawId }],
        userVerification: "required",
        timeout: 60_000,
      },
    });
    if (!assertion) {
      state.webauthnOk = false;
      toast("The authenticator did not sign the challenge. Nothing was sent.");
      return;
    }
    state.webauthnOk = true;
    state.presenceAck = false;
    render();
    toast("This browser signed a challenge. The record will say webauthn_local. That is presence, not authority.");
  } catch (error) {
    state.webauthnOk = false;
    const name = error instanceof DOMException ? error.name : "";
    if (name === "SecurityError") {
      toast("This address cannot host the ceremony. Use localhost, not an IP. Nothing was sent.");
      return;
    }
    toast("The ceremony did not finish. Nothing was sent.");
  }
}

function inboxGlance(): string {
  const current = allCases().find((item) => item.id === state.selected);
  const doc = current ? docFor(current.caseRef) : null;
  if (doc) return `Record ${doc.id}. Policy ${doc.policyVersion}. Revoke ${doc.revokeStatus}.`;
  const waiting = allCases().filter((item) => !isClosed(item.caseRef)).length;
  if (waiting === 0) return "Inbox clear. Nothing needs a person.";
  if (waiting === 1) return "1 challenge needs a person.";
  return `${waiting} challenges need a person.`;
}

function timeline(item: QueueCase): HTMLElement {
  const row = state.log.find((entry) => entry.audit.caseRef === item.caseRef);
  const steps: Array<[string, string, boolean]> = [
    ["Requested", item.queued, true],
    [row ? outcomeLabel(row.audit.disposition) : "Waiting", row ? "A person decided" : "Needs a person", Boolean(row)],
    ["Receipt", row?.decisionRecordId ?? "Not issued yet", Boolean(row?.decisionRecordId)],
  ];
  const list = h("ol", "timeline");
  for (const [label, detailText, done] of steps) {
    list.append(h("li", done ? "done" : "wait", [h("strong", "", [label]), h("span", "", [detailText])]));
  }
  return list;
}

function jumpPalette(visible: QueueCase[]): HTMLElement {
  const query = state.jump.trim().toLowerCase();
  const matches = visible.filter((item) => `${item.title} ${item.caseRef} ${item.agent}`.toLowerCase().includes(query));
  const back = h("div", "dialog-back");
  const card = h("div", "dialog palette", [], { role: "dialog", "aria-modal": "true", "aria-label": "Jump to a challenge" });
  const input = el("input", { id: "jump", type: "text", placeholder: "Jump to a challenge", "aria-label": "Jump to a challenge" });
  input.value = state.jump;
  input.addEventListener("input", () => {
    state.jump = input.value;
    render();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const next = matches[0];
    if (!next) return;
    state.selected = next.id;
    state.palette = false;
    state.jump = "";
    state.confirmed = false;
    state.last = null;
    state.presenceAck = false;
    render();
  });
  card.append(input);
  const list = h("div", "jump-list");
  if (matches.length === 0) {
    list.append(h("p", "", ["No matching challenge. Try a case id, or press Escape."]));
  }
  for (const item of matches) {
    const button = el("button", { type: "button", class: "qrow" });
    button.append(h("span", "q-title", [item.title]), h("span", "q-foot", [`${item.caseRef} · ${riskWord(item)} risk`]));
    button.addEventListener("click", () => {
      state.selected = item.id;
      state.palette = false;
      state.jump = "";
      state.confirmed = false;
      state.last = null;
      state.presenceAck = false;
      render();
    });
    list.append(button);
  }
  card.append(list);
  back.addEventListener("click", (event) => {
    if (event.target === back) {
      state.palette = false;
      render();
    }
  });
  back.append(card);
  queueMicrotask(() => {
    const field = document.querySelector<HTMLInputElement>("#jump");
    field?.focus();
    const end = field?.value.length ?? 0;
    field?.setSelectionRange(end, end);
  });
  return back;
}

function assignPanel(): HTMLElement {
  const panel = h("section", "playbook-assign", [
    h("p", "section-label", ["Playbook"]),
    h("p", "summary", [`${PLAYBOOK_NAME} is the governance for this challenge. Assign it to another agent to reuse the same rules.`]),
  ]);
  const select = el("select", { class: "desk-select", "aria-label": "Agent to assign" });
  for (const agent of ["drafter-03", "scout-01"]) {
    const option = el("option", { value: agent });
    option.textContent = agent;
    if (agent === state.assignAgent) option.selected = true;
    select.append(option);
  }
  select.addEventListener("change", () => {
    state.assignAgent = select.value;
  });
  const button = el("button", { type: "button", class: "btn btn-secondary" });
  button.textContent = "Assign this playbook";
  button.addEventListener("click", () => {
    const agentId = state.assignAgent;
    if (desk.assignments().some((row) => row.agentId === agentId)) {
      toast(`${agentId} already uses ${PLAYBOOK_NAME}.`);
      return;
    }
    desk.assignPlaybook(agentId, PLAYBOOK_ID);
    state.log.unshift({
      audit: {
        at: TIER_NOW,
        actor: "J. Rivera",
        action: "assign_playbook",
        caseRef: "PLAY-BOOK",
        reason: "playbook_reused",
        outcome: "allow",
        disposition: "recorded",
        argsHash: digest(canonical({ agentId, playbookId: PLAYBOOK_ID })),
        synthetic: true,
      },
      receipt: null,
      agentId,
      playbookId: PLAYBOOK_ID,
      playbookName: PLAYBOOK_NAME,
      decisionRecordId: null,
      decision: null,
    });
    state.agentFilter = "all";
    state.playbookFilter = "all";
    render();
    toast(`${PLAYBOOK_NAME} assigned to ${agentId}.`);
  });
  panel.append(h("div", "assign-row", [select, button]));
  const using = desk.assignments().map((row) => `${row.agentId} uses ${row.playbookName}`);
  panel.append(h("ul", "assign-list", using.map((line) => h("li", "", [line]))));
  return panel;
}

function auditPanel(): HTMLElement {
  const rows = visibleLog();
  const panel = h("section", "audit", [
    h("div", "audit-head", [
      h("h2", "section-label", ["Decision log"]),
      h("div", "actions", [
        exportButton("JSON", "application/json", decisionJson),
        exportButton("CSV", "text/csv", decisionCsv),
      ]),
    ]),
  ]);
  panel.append(h("div", "log-filters", [logSelect("Agent", "agentFilter", ["all", "drafter-02", "drafter-03", "scout-01"]), logSelect("Playbook", "playbookFilter", ["all", PLAYBOOK_ID])]));
  const table = document.createElement("table");
  table.append(
    h("thead", "", [
      h("tr", "", [th("Time"), th("Agent"), th("Playbook"), th("Case"), th("Outcome"), th("Receipt"), th("Why")]),
    ]),
  );
  const body = document.createElement("tbody");
  if (rows.length === 0) {
    body.append(h("tr", "", [h("td", "", ["No decisions for this filter. A timeout is a denial, and it will show up here."], { colspan: "7" })]));
  }
  for (const row of rows) {
    body.append(
      h("tr", "", [
        h("td", "mono", [row.audit.at.slice(11, 19)]),
        h("td", "mono", [row.agentId]),
        h("td", "", [row.playbookName]),
        h("td", "", [row.audit.caseRef]),
        h("td", "", [outcomeLabel(row.audit.disposition)]),
        h("td", "mono", [row.receipt?.id ?? "none"]),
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
  if (mode === "approve" && HIGH_TOOLS.has(item.tool) && !state.webauthnOk && !(STUB_FLAG && state.presenceAck)) {
    toast("High risk needs a finished WebAuthn ceremony. Nothing was sent.");
    return;
  }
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
    const doc = signRecord(review.receipt);
    state.log.unshift({
      audit: review.audit,
      receipt: review.receipt,
      agentId: "drafter-02",
      playbookId: PLAYBOOK_ID,
      playbookName: PLAYBOOK_NAME,
      decisionRecordId: doc.id,
      decision: doc,
    });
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
  const doc = signRecord(revoked.receipt);
  state.log.unshift({
    audit: revoked.audit,
    receipt: revoked.receipt,
    agentId: "drafter-02",
    playbookId: PLAYBOOK_ID,
    playbookName: PLAYBOOK_NAME,
    decisionRecordId: doc.id,
    decision: doc,
  });
  render();
}

function signRecord(receipt: Receipt): DecisionRecordDoc {
  const doc = issueDecisionRecord({
    id: `dr_tier_${state.log.length}`,
    receipt,
    namespaceId: desk.namespace().id,
    profileId: desk.profile().id,
    playbookId: PLAYBOOK_ID,
    playbookVersion: playbookJson.version,
    policyId: tierPolicy.id,
    policyVersion: tierPolicy.version,
    prevHash: state.head?.payloadHash ?? null,
    presence: state.webauthnOk ? "webauthn_local" : STUB_FLAG && state.presenceAck ? "passkey_stub" : "software",
    auditorPrivateKey: demoPrivateKey("auditor"),
  });
  state.head = doc;
  return doc;
}

function docFor(caseRef: string): DecisionRecordDoc | null {
  return state.log.find((row) => row.audit.caseRef === caseRef && row.decision)?.decision ?? null;
}

function approvedHere(caseRef: string): boolean {
  const row = state.log.find((item) => item.audit.caseRef === caseRef);
  return row?.audit.disposition === "would_have_sent" || row?.audit.disposition === "would_have_closed";
}

function invitePanel(): HTMLElement {
  const panel = h("section", "invite", [], { "aria-label": "Next approval" });
  panel.append(
    h("p", "section-label", ["Next person"]),
    h("p", "presence-note", [
      "Request an approval from someone on this desk. The link opens here. It does not send mail. They still prove presence and approve. That is not a passkey product.",
    ]),
  );
  if (!state.inviteOpen) {
    panel.append(action("Request an approval from someone", "btn btn-secondary", () => {
      state.inviteOpen = true;
      render();
    }, "request-next"));
    return panel;
  }
  const caseField = el("input", { id: "invite-case", type: "text", "aria-label": "Case" });
  caseField.value = state.inviteCase;
  caseField.addEventListener("input", () => {
    state.inviteCase = caseField.value;
  });
  const noteField = el("input", { id: "invite-note", type: "text", "aria-label": "Note for the next person" });
  noteField.value = state.inviteNote;
  noteField.addEventListener("input", () => {
    state.inviteNote = noteField.value;
  });
  const copy = action("Copy request link", "btn btn-primary", () => {
    const ask = parseAsk(state.inviteCase, state.inviteNote);
    if (!ask) {
      toast("Use a case like ACAT-9001 and a plain note. Nothing was sent.");
      return;
    }
    const url = askUrl(location.origin, location.pathname, ask);
    copy.dataset.inviteUrl = url;
    const clip = navigator.clipboard;
    if (!clip || typeof clip.writeText !== "function") {
      toast("Link ready");
      return;
    }
    void clip.writeText(url).then(
      () => toast("Link copied"),
      () => toast("Link ready"),
    );
  }, "invite-copy");
  const open = action("Open it on this desk", "btn btn-secondary", () => {
    const ask = parseAsk(state.inviteCase, state.inviteNote);
    if (!ask) {
      toast("Use a case like ACAT-9001 and a plain note. Nothing was sent.");
      return;
    }
    acceptAsk(ask);
  });
  panel.append(caseField, noteField, h("div", "challenge-actions", [copy, open]));
  return panel;
}

function acceptAsk(ask: Ask): void {
  const item = caseFromAsk(ask);
  if (!allCases().some((row) => row.caseRef === item.caseRef)) asks.unshift(item);
  state.selected = allCases().find((row) => row.caseRef === item.caseRef)?.id ?? item.id;
  state.webauthnOk = false;
  state.presenceAck = false;
  state.inviteOpen = false;
  state.confirmed = false;
  render();
}

function recordCard(doc: DecisionRecordDoc): HTMLElement {
  return h(
    "section",
    "record-banner",
    [
      h("p", "section-label", ["Decision record"]),
      h("p", "record-id", [doc.id]),
      h("dl", "record-facts", [
        fact("Revoke", doc.revokeStatus),
        fact("Policy", `${doc.policyId} ${doc.policyVersion}`),
        fact("Presence", presenceLabel(doc.presence)),
        fact("Playbook", doc.playbookVersion),
        fact("Approver", doc.approverLabel ?? "Standing policy"),
      ]),
      h("script", "", [JSON.stringify(doc)], { id: "decision-record-json", type: "application/json" }),
    ],
    {
      "data-decision-record": "true",
      "data-record-id": doc.id,
      "data-revoke": doc.revokeStatus,
      "data-policy": doc.policyVersion,
      "data-presence": doc.presence,
    },
  );
}

function riskWord(item: QueueCase): "High" | "Normal" {
  return HIGH_TOOLS.has(item.tool) || item.severity === "High" ? "High" : "Normal";
}

function presenceLabel(presence: DecisionRecordDoc["presence"]): string {
  if (presence === "passkey_stub") return "passkey_stub, checkbox";
  if (presence === "webauthn_local") return "webauthn_local, this browser";
  return presence;
}

function fact(label: string, value: string): HTMLElement {
  return h("div", "", [h("dt", "", [label]), h("dd", "", [value])]);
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

function allCases(): QueueCase[] {
  return [...asks, ...QUEUE];
}

function visibleCases(): QueueCase[] {
  const rows = allCases();
  if (state.filter === "all") return rows;
  return rows.filter((item) => !isClosed(item.caseRef));
}

function isClosed(caseRef: string): boolean {
  const row = state.log.find((item) => item.audit.caseRef === caseRef);
  if (!row) return false;
  return ["would_have_sent", "would_have_closed", "blocked", "escalated", "revoked"].includes(row.audit.disposition);
}

function statusFor(item: QueueCase): { className: string; label: string } {
  const row = state.log.find((entry) => entry.audit.caseRef === item.caseRef);
  if (!row) return riskWord(item) === "High" ? { className: "pill pill-pending", label: "Needs a person" } : { className: "pill pill-pending", label: "Pending" };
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

function visibleLog(): LogRow[] {
  return state.log.filter((row) => {
    if (state.agentFilter !== "all" && row.agentId !== state.agentFilter) return false;
    if (state.playbookFilter !== "all" && row.playbookId !== state.playbookFilter) return false;
    return true;
  });
}

function decisionJson(rows: LogRow[]): string {
  return `${JSON.stringify(
    {
      playbookId: PLAYBOOK_ID,
      playbookName: PLAYBOOK_NAME,
      entries: rows.map((row) => ({
        at: row.audit.at,
        agentId: row.agentId,
        playbookId: row.playbookId,
        caseRef: row.audit.caseRef,
        outcome: row.audit.disposition,
        reason: row.audit.reason,
        receiptId: row.receipt?.id ?? null,
        decisionRecordId: row.decisionRecordId,
      })),
    },
    null,
    2,
  )}\n`;
}

function decisionCsv(rows: LogRow[]): string {
  const header = ["at", "agentId", "playbookId", "caseRef", "outcome", "reason", "receiptId", "decisionRecordId"];
  const lines = [header.join(",")];
  for (const row of rows) {
    lines.push(
      [row.audit.at, row.agentId, row.playbookId, row.audit.caseRef, row.audit.disposition, row.audit.reason, row.receipt?.id ?? "", row.decisionRecordId ?? ""].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

function logSelect(label: string, key: "agentFilter" | "playbookFilter", values: string[]): HTMLElement {
  const wrap = h("label", "log-filter", [label]);
  const select = el("select", { class: "desk-select" });
  for (const value of values) {
    const option = el("option", { value });
    option.textContent = value === PLAYBOOK_ID ? PLAYBOOK_NAME : value === "all" ? `All ${label.toLowerCase()}s` : value;
    if (value === state[key]) option.selected = true;
    select.append(option);
  }
  select.addEventListener("change", () => {
    state[key] = select.value;
    render();
  });
  wrap.append(select);
  return wrap;
}

function exportButton(label: string, type: string, build: (rows: LogRow[]) => string): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-secondary btn-sm" });
  button.textContent = label;
  button.addEventListener("click", () => download(`tier-decisions-synthetic.${label === "JSON" ? "json" : "csv"}`, build(visibleLog()), type));
  return button;
}

function action(label: string, className: string, onClick: () => void, id?: string): HTMLButtonElement {
  const button = el("button", { type: "button", class: className });
  if (id) button.id = id;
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
  state.presenceAck = false;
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
