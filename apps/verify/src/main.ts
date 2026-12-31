import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./styles.css";
import "../../../packages/ui/src/redesign.css";
import tierPolicy from "../../../packages/kit/policy/tier.json";
import {
  buildSamePartyDecision,
  readHapsFixture,
  verifyDecisionRecord,
  publicSampleFirm,
  publicSamplePlaybook,
  verifyPayload,
  type DecisionCheck,
  type DecisionRecordDoc,
  type Receipt,
  type VerificationView,
} from "@gatepass/kit";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { statusIcon } from "../../../packages/ui/src/status.js";
import { bindSpotlight, mountSpotlight } from "../../../packages/ui/src/spotlight.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";
import { sampleDecisionJson, sharedRevokedDecision, sharedSampleChain, sharedSampleDecision, sharedTamperedDecision } from "./sample.js";
import { OG_CARDS, verdictSlugFromWord, type OgSlug } from "./og-copy.js";
import { payloadFromHash, shareUrl } from "./share.js";
import { signupHref } from "./signup-url.js";

function displayRecordId(id: string): string {
  return id.includes("sample") ? "fixture record" : id;
}
import { mountMandate, type MandateHandle } from "../../www/src/mandate/mount.js";
import { emptyGraph, errorGraph, graphFromCheck, graphFromVerification, loadingGraph, publicPolicyName, wantsGraph } from "../../www/src/mandate/model.js";

initTheme();
queueMicrotask(() => mountSpotlight());

const sample = sharedSampleChain();
const sampleDecision = sharedSampleDecision();
const revokedDecision = sharedRevokedDecision();
const tamperedDecision = sharedTamperedDecision();
const sameParty = buildSamePartyDecision(tierPolicy);

type Mode = "sample" | "tampered" | "decision" | "revoked" | "rejected" | "paste";

const MODES: Array<[string, Mode]> = [
  ["Fixture", "decision"],
  ["Tampered", "tampered"],
  ["Revoked", "revoked"],
  ["Rejected", "rejected"],
  ["Receipt", "sample"],
  ["Paste", "paste"],
];

const state: {
  mode: Mode;
  paste: string;
  submitted: boolean;
  loading: boolean;
  view: VerificationView | null;
  decision: DecisionCheck | null;
  focusId: string | undefined;
  motion: "" | "is-in" | "is-bad";
  arrivedByLink: boolean;
  linkBroken: boolean;
  surface: "receipt" | "graph";
} = {
  mode: "paste",
  paste: "",
  submitted: false,
  loading: false,
  view: null,
  decision: null,
  focusId: undefined,
  motion: "",
  arrivedByLink: false,
  linkBroken: false,
  surface: wantsGraph(new URLSearchParams(location.search).get("view")) ? "graph" : "receipt",
};

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

loadShared();
let mandate: MandateHandle | null = null;
const shell = document.createElement("div");
shell.append(topbar(), productNav(), stage());
app.replaceChildren(shell);
if (!location.hash.startsWith("#gp=")) {
  const routed = modeFromPath();
  if (routed) selectMode(routed);
  else renderPanel();
} else renderPanel();
watchDrops();
watchKeys();
if (state.arrivedByLink) {
  window.requestAnimationFrame(() => {
    const target = state.surface === "graph"
      ? document.querySelector<HTMLElement>("#mandate-title")
      : document.querySelector<HTMLElement>("#verdict");
    target?.focus();
  });
}

function onGatepassHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "usegatepass.com" || host.endsWith(".usegatepass.com");
}

function topbar(): HTMLElement {
  const home = onGatepassHost(location.hostname) ? "https://usegatepass.com" : "/";
  const brand = h("a", "brand", [h("span", "mark", [sealMark()]), h("span", "brand-lockup", [h("span", "brand-name", ["GatePass"]), h("span", "brand-line", ["Agent Action Receipts"])])], {
    href: home,
  });
  brand.setAttribute("aria-label", "GatePass home");
  const right = h("div", "top-actions", [h("span", "sample-label", ["Fixture"])]);
  right.append(themeToggle(), copyLinkButton());
  const share = shareButton();
  if (share) right.append(share);
  return h("header", "topbar", [brand, right]);
}

function copyLinkButton(): HTMLButtonElement {
  const button = el("button", { type: "button", class: "btn btn-ghost btn-sm", id: "copy-link" });
  button.textContent = "Copy link";
  button.addEventListener("click", () => {
    const url = currentShareUrl();
    button.dataset.shareUrl = url;
    copyText(url, url.includes("#gp=") ? "Copied. Anyone with this link sees the same check." : "Copied this page.");
    flash(button, "Copied");
  });
  return button;
}

function shareButton(): HTMLButtonElement | null {
  if (typeof navigator.share !== "function") return null;
  const button = el("button", { type: "button", class: "btn btn-ghost btn-sm", id: "share-link" });
  button.textContent = "Share";
  button.addEventListener("click", () => {
    const url = currentShareUrl();
    button.dataset.shareUrl = url;
    void navigator.share({ title: "GatePass", text: shareLine(url) }).catch(() => {
      /* The person dismissed the share sheet. */
    });
  });
  return button;
}

function currentShareUrl(): string {
  const slug = verdictSlug();
  const path = slug ? `/s/${slug}/` : location.pathname;
  return shareUrl(location.origin, path, currentPayload());
}

function verdictSlug(): OgSlug | null {
  if (state.decision) return verdictSlugFromWord(verdictWord(state.decision));
  if (state.view?.tone === "verified") {
    return state.view.receipts.some((receipt) => receipt.result === "revoked") ? "revoked" : "valid";
  }
  if (state.view?.tone === "rejected") return "tampered";
  return null;
}

function modeFromPath(): Mode | null {
  const path = location.pathname.replace(/\/$/, "");
  if (path.endsWith("/s/valid")) return "decision";
  if (path.endsWith("/s/tampered")) return "tampered";
  if (path.endsWith("/s/revoked")) return "revoked";
  if (path.endsWith("/s/rejected")) return "rejected";
  return null;
}

function currentPayload(): string | null {
  if (state.mode === "sample") return JSON.stringify({ chain: sample.chain, focusId: sample.focusId });
  if (state.mode === "decision") return sampleDecisionJson();
  if (state.mode === "revoked") return JSON.stringify(revokedDecision);
  if (state.mode === "rejected") return JSON.stringify(sameParty);
  if (state.mode === "tampered") return JSON.stringify(tamperedDecision);
  if (state.mode === "paste" && state.submitted && state.paste.trim()) return state.paste.trim();
  return null;
}

function shareLine(url: string): string {
  const word = state.decision ? verdictWord(state.decision) : state.view ? (state.view.tone === "verified" ? "Verified" : "Invalid") : "Record";
  const id = state.decision?.record?.id;
  const synthetic = state.decision?.record?.synthetic === true;
  return `${word} Decision Record${id ? ` ${displayRecordId(id)}` : ""}.${synthetic ? " Fixture record." : ""} Check the signature: ${url}`;
}

function stage(): HTMLElement {
  const node = h("main", "stage", [
    linkNote(),
    h("section", "hero", [
      h("p", "eyebrow-pill", ["Cryptographic verifier"]),
      h("h1", "", ["Check a Decision Record."]),
      h("p", "lede", ["Paste a GatePass link. This page reports Valid, Tampered, Revoked, or Rejected from the signature. No account. Not a certification."]),
      statusLegend(),
      h("p", "status-glance", [verdictLine()], { id: "glance-status" }),
    ]),
  ]);
  const modes = h("div", "modes", [], { role: "tablist", "aria-label": "Record to check" });
  for (const [label, mode] of MODES) modes.append(modeButton(label, mode));
  node.append(modes, h("div", "", [], { id: "panel" }), specFooter());
  return node;
}

function linkNote(): HTMLElement {
  if (!state.arrivedByLink || hiddenNote()) return h("div", "");
  const box = h("div", state.linkBroken ? "link-note is-bad" : "link-note", [], { role: "status" });
  const text = state.linkBroken
    ? "This link does not contain a record this page can read."
    : "Someone sent you this record. It was checked in this browser. No account.";
  box.append(h("p", "", [text]));
  const dismiss = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
  dismiss.textContent = "Dismiss";
  dismiss.addEventListener("click", () => {
    try {
      sessionStorage.setItem("gp-link-note", "hide");
    } catch {
      /* The note can still close for this view. */
    }
    box.remove();
  });
  if (state.linkBroken) {
    const open = el("button", { type: "button", class: "btn btn-secondary btn-sm" });
    open.textContent = "Open the fixture";
    open.addEventListener("click", () => {
      box.remove();
      selectMode("decision");
    });
    box.append(h("div", "cta-row", [open, dismiss]));
  } else box.append(dismiss);
  return box;
}

function hiddenNote(): boolean {
  try {
    return sessionStorage.getItem("gp-link-note") === "hide";
  } catch {
    return false;
  }
}

function modeButton(label: string, mode: Mode): HTMLButtonElement {
  const button = el("button", { type: "button", role: "tab", id: `mode-${mode}` });
  button.textContent = label;
  button.dataset.mode = mode;
  button.setAttribute("aria-controls", "panel");
  button.addEventListener("click", () => selectMode(mode));
  return button;
}

function selectMode(mode: Mode): void {
  state.mode = mode;
  state.loading = false;
  state.linkBroken = false;
  if (mode === "sample") {
    state.decision = null;
    state.view = verifyPayload(sample, checkOptions());
    state.focusId = sample.focusId;
    state.motion = "is-in";
  } else if (mode === "decision") {
    state.view = null;
    state.decision = verifyDecisionRecord(sampleDecision, checkOptions());
    state.focusId = sampleDecision.id;
    state.motion = "is-in";
  } else if (mode === "tampered") {
    state.view = null;
    state.decision = verifyDecisionRecord(tamperedDecision, checkOptions());
    state.focusId = tamperedDecision.id;
    state.motion = "is-bad";
  } else if (mode === "revoked") {
    state.view = null;
    state.decision = verifyDecisionRecord(revokedDecision, checkOptions());
    state.focusId = revokedDecision.id;
    state.motion = "is-in";
  } else if (mode === "rejected") {
    state.view = null;
    state.decision = verifyDecisionRecord(sameParty, checkOptions());
    state.focusId = sameParty.id;
    state.motion = "is-bad";
  } else if (state.submitted) {
    inspect(state.paste.trim());
    state.motion = state.decision ? (state.decision.ok ? "is-in" : "is-bad") : state.view?.tone === "rejected" ? "is-bad" : "is-in";
  } else {
    state.view = null;
    state.decision = null;
    state.motion = "";
  }
  renderPanel();
}

function renderPanel(): void {
  mandate?.destroy();
  mandate = null;
  const status = document.querySelector("#glance-status");
  if (status) status.textContent = verdictLine();
  if (state.decision) document.title = `${verdictWord(state.decision)} · GatePass`;
  else if (state.view?.tone === "rejected") document.title = "Invalid · GatePass";
  else if (state.view?.tone === "verified") document.title = "Verified · GatePass";
  else document.title = "GatePass · Check a Decision Record";
  applyOg();
  const panel = document.querySelector("#panel");
  if (!panel) return;
  document.querySelectorAll<HTMLButtonElement>(".modes button").forEach((button) => {
    const on = button.dataset.mode === state.mode;
    button.setAttribute("aria-selected", String(on));
    button.tabIndex = on ? 0 : -1;
  });
  document.querySelector(".stage")?.classList.toggle("is-graph", state.surface === "graph");
  panel.replaceChildren();
  panel.append(viewSwitch());
  if (state.surface === "graph") {
    paintGraph(panel);
    return;
  }
  if (state.mode === "paste") panel.append(pasteForm());
  if (state.loading) {
    panel.append(loadingCard());
    return;
  }
  if (state.mode === "paste" && !state.submitted) {
    panel.append(emptyPaste());
    return;
  }
  if (state.decision) {
    panel.append(decisionCard(state.decision));
    panel.append(resultActions(verdictWord(state.decision) === "Valid"));
    panel.append(sampleFoot());
    return;
  }
  if (!state.view) return;
  panel.append(receiptCard(state.view));
  if (state.view.tone === "rejected") panel.append(recover());
  panel.append(resultActions(false));
  panel.append(sampleFoot());
}

function applyOg(): void {
  const slug = verdictSlug() ?? "record";
  const card = OG_CARDS[slug];
  setMeta("og:title", card.title);
  setMeta("og:description", card.description);
  setMeta("og:image", `/og/${slug}.png`);
  setMeta("twitter:title", card.title, "name");
  setMeta("twitter:description", card.description, "name");
  setMeta("twitter:image", `/og/${slug}.png`, "name");
  const cardName = document.querySelector('meta[name="twitter:card"]');
  if (cardName) cardName.setAttribute("content", "summary_large_image");
}

function setMeta(key: string, content: string, attr: "property" | "name" = "property"): void {
  let node = document.querySelector(`meta[${attr}="${key}"]`);
  if (!node) {
    node = document.createElement("meta");
    node.setAttribute(attr, key);
    document.head.append(node);
  }
  node.setAttribute("content", content);
}

function viewSwitch(): HTMLElement {
  const row = h("div", "view-switch", [], { role: "tablist", "aria-label": "Record view" });
  row.append(surfaceButton("Receipt", "receipt"), surfaceButton("Graph", "graph"));
  row.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    setSurface(state.surface === "receipt" ? "graph" : "receipt");
    document.querySelector<HTMLButtonElement>(state.surface === "graph" ? "#view-graph" : "#view-receipt")?.focus();
  });
  return row;
}

function surfaceButton(label: string, surface: "receipt" | "graph"): HTMLButtonElement {
  const button = el("button", { type: "button", role: "tab", id: surface === "graph" ? "view-graph" : "view-receipt" });
  button.textContent = label;
  button.setAttribute("aria-selected", String(state.surface === surface));
  button.tabIndex = state.surface === surface ? 0 : -1;
  button.addEventListener("click", () => setSurface(surface));
  return button;
}

function setSurface(surface: "receipt" | "graph"): void {
  state.surface = surface;
  const url = new URL(location.href);
  if (surface === "receipt") url.searchParams.delete("view");
  else if (!url.searchParams.get("view")) url.searchParams.set("view", "graph");
  history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  renderPanel();
}

function paintGraph(panel: Element): void {
  const host = h("div", "mandate-host");
  panel.append(host);
  const slug = verdictSlug();
  mandate = mountMandate(host, {
    context: "verify",
    graph: currentMandateGraph(),
    shareOrigin: location.origin,
    sharePath: slug ? `/s/${slug}/` : location.pathname,
    onOpenSample: () => {
      state.linkBroken = false;
      state.surface = "graph";
      selectMode("decision");
    },
    onRetry: () => {
      state.linkBroken = false;
      state.arrivedByLink = false;
      state.paste = "";
      state.submitted = false;
      const url = new URL(location.href);
      url.hash = "";
      history.replaceState(null, "", `${url.pathname}${url.search}`);
      selectMode("paste");
    },
  });
  if (state.loading) return;
  if (state.decision) {
    panel.append(resultActions(verdictWord(state.decision) === "Valid"));
    panel.append(sampleFoot());
    return;
  }
  if (state.view) {
    panel.append(resultActions(false));
    panel.append(sampleFoot());
  }
}

function currentMandateGraph() {
  if (state.loading) return loadingGraph();
  if (state.linkBroken) {
    return errorGraph(
      "This link cannot be read",
      "This link does not contain a record this page can read. Paste a Decision Record or open a #gp= link.",
    );
  }
  if (state.mode === "paste" && !state.submitted) return emptyGraph();
  if (state.decision) return graphFromCheck(state.decision, { synthetic: state.mode !== "paste" });
  if (state.view) return graphFromVerification(state.view, state.focusId);
  return emptyGraph();
}

function sampleFoot(): HTMLElement {
  const text = state.mode === "paste"
    ? "A match is a signature check. Not a certification."
    : "Fixture receipts use a public test key. A match is a signature check.";
  return h("p", "footnote", [text]);
}

function resultActions(issue: boolean): HTMLElement {
  const row = h("div", "cta-row");
  if (issue) row.append(issueCta());
  const copy = el("button", { type: "button", class: "btn btn-secondary", id: "copy-line" });
  copy.textContent = "Copy a line";
  copy.addEventListener("click", () => {
    const url = currentShareUrl();
    copyText(shareLine(url), "Copied. Paste it where you already talk. The link is the check.");
    flash(copy, "Copied");
  });
  row.append(copy);
  return row;
}

function recover(): HTMLElement {
  const open = el("button", { type: "button", class: "btn btn-secondary" });
  open.textContent = "Open the fixture";
  open.addEventListener("click", () => selectMode("decision"));
  return h("div", "cta-row", [open]);
}

function pasteForm(): HTMLElement {
  const form = h("form", "paste");
  const label = h("label", "", ["Receipt or decision record"]);
  label.setAttribute("for", "payload");
  const area = el("textarea", { id: "payload", spellcheck: "false", "aria-describedby": "paste-hint" });
  area.placeholder = "Paste JSON, or drop a .json file.";
  area.value = state.paste;
  area.addEventListener("input", () => {
    state.paste = area.value;
  });
  const fileLabel = h("label", "file-pick", ["Choose a JSON file"]);
  fileLabel.setAttribute("for", "payload-file");
  const file = el("input", { id: "payload-file", type: "file", accept: "application/json,.json" });
  file.addEventListener("change", () => {
    const chosen = file.files?.[0];
    if (chosen) takeFile(chosen);
  });
  const submit = el("button", { type: "submit", class: "btn btn-primary" });
  submit.textContent = "Check this link";
  form.append(label, area, h("p", "paste-hint", ["No account. The page reads the record, not a message body."], { id: "paste-hint" }), h("div", "paste-actions", [fileLabel, file, submit]));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    state.submitted = true;
    state.loading = true;
    state.motion = "is-in";
    renderPanel();
    window.setTimeout(() => {
      inspect(state.paste.trim() || " ");
      state.focusId = undefined;
      state.loading = false;
      state.motion = state.decision ? (state.decision.ok ? "is-in" : "is-bad") : state.view?.tone === "rejected" ? "is-bad" : "is-in";
      renderPanel();
      document.querySelector<HTMLElement>("#verdict")?.focus();
    }, 160);
  });
  return form;
}

function specFooter(): HTMLElement {
  const note = h("p", "footnote spec-foot");
  const link = el("a", { href: "/SPEC.md" });
  link.textContent = "Decision Record spec v0.1, experimental";
  note.append("Format: ", link, ". Not an IETF standard.");
  return note;
}

function issueCta(): HTMLElement {
  const row = h("div", "cta");
  const link = el("a", { href: signupHref(import.meta.env.GATEPASS_SIGNUP_URL, "verify", "mint"), id: "issue-own", class: "btn btn-primary" });
  link.textContent = "Issue your own Decision Record";
  row.append(link);
  return row;
}

function statusLegend(): HTMLElement {
  const rows: Array<[string, string]> = [
    ["Valid", "The signature matches and this record still stands. If it says Fixture, the public test key signed it."],
    ["Tampered", "The signature does not match, or the arguments changed after signing. Facts stay hidden."],
    ["Revoked", "The signature still matches. The authority does not stand."],
    ["Rejected", "The requester and the approver are the same party. A matching signature does not make that approval valid."],
  ];
  const list = h("dl", "status-words");
  for (const [word, text] of rows) list.append(h("div", "", [h("dt", "", [word]), h("dd", "", [text])]));
  return list;
}

function checkOptions(): { mode: "sample"; now: string } {
  return { mode: "sample", now: new Date().toISOString() };
}

function emptyPaste(): HTMLElement {
  return h("section", "card empty", [
    h("h2", "", ["Paste a link, or try the fixture."]),
    h("p", "", ["Paste a verify link or the record JSON in the box above. The #gp= part stays in this browser. Nothing is sent to a server."]),
    recover(),
  ]);
}

function loadingCard(): HTMLElement {
  return h("section", "card receipt", [
    h("div", "loading", [h("div", "skel"), h("div", "skel"), h("div", "skel")]),
    h("p", "status-line", ["Checking the signature."], { role: "status" }),
  ]);
}

function inspect(raw: string): void {
  let parsed: unknown = raw;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    parsed = raw;
  }
  if (isHaps(parsed)) {
    const read = readHapsFixture(parsed);
    if (read.verdict === "haps_only") {
      state.decision = { ok: false, record: null, errors: ["haps_only"], callable: false };
    } else if (read.record) {
      state.decision = {
        ok: read.ok,
        record: read.record,
        errors: read.errors,
        callable: read.verdict === "valid",
      };
    } else {
      state.decision = { ok: false, record: null, errors: read.errors, callable: false };
    }
    state.view = null;
    return;
  }
  if (isDecision(parsed)) {
    state.decision = verifyDecisionRecord(parsed, checkOptions());
    state.view = null;
    return;
  }
  state.decision = null;
  state.view = verifyPayload(raw, checkOptions());
}

function isHaps(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const record = value as { haps?: string; intent_hash?: string; claims?: { intent_hash?: string } };
  return record.haps === "0.4" || typeof record.intent_hash === "string" || typeof record.claims?.intent_hash === "string";
}

function isDecision(value: unknown): value is DecisionRecordDoc {
  return Boolean(value) && typeof value === "object" && (value as { kind?: string }).kind === "gatepass.decision";
}

function decisionCard(check: DecisionCheck): HTMLElement {
  const card = h("article", `card receipt ${state.motion}`.trim());
  card.setAttribute("aria-live", "polite");
  const word = verdictWord(check);
  const record = check.record;
  const showFacts = Boolean(record) && (check.ok || check.errors.includes("same_party"));
  card.append(verdictGlance(word, decisionWhy(check), showFacts && record ? displayRecordId(record.id) : undefined));
  card.classList.add("spotlight", "sheen");
  bindSpotlight(card);
  if (!showFacts || !record) return card;
  const approver = record.approverId ? `${record.approverLabel ?? record.approverId} · ${record.approverId}` : "Standing policy";
  const rows: Array<[string, string]> = [
    ["Case", record.caseRef],
    ["Action", record.tool],
    ["Result", record.result === "revoked" ? "Revoked" : humanResult(record.result)],
    ["Requester", record.agentId],
    ["Approver", approver],
    ["Policy", `${publicPolicyName(record.policyId)} ${record.policyVersion}`],
    ["Playbook", publicPlaybook(record.playbookId, record.playbookVersion)],
    ["Revoke", record.revokeStatus === "revoked" ? "Revoked" : "Active"],
    ["Chain", record.prevHash ? "Linked" : "First"],
    ...recordkeepingRows(record),
  ];
  const list = h("dl", "fields");
  for (const [label, value] of rows) list.append(h("div", "field", [h("dt", "", [label]), h("dd", "", [value])]));
  card.append(list);
  card.append(decisionHashes(record));
  return card;
}

function decisionHashes(record: DecisionRecordDoc): HTMLElement {
  const block = h("div", "instrument-hash hashes");
  block.append(
    hashRow("Args", record.argsHash),
    hashRow("Action", record.actionHash),
    hashRow("Payload", record.payloadHash),
    hashRow("Ed25519", record.signature),
    hashRow("Signer", record.publicKey),
  );
  if (record.prevHash) block.append(hashRow("Prev", record.prevHash));
  return block;
}

function receiptCard(view: VerificationView): HTMLElement {
  const focus = view.receipts.find((receipt) => receipt.id === state.focusId) ?? view.receipts.at(-1) ?? null;
  const card = h("article", `card receipt spotlight sheen ${state.motion}`.trim());
  card.setAttribute("aria-live", "polite");
  card.append(glance(view, focus?.id ?? ""));
  bindSpotlight(card);
  if ((view.tone === "verified" || view.tone === "unknown_issuer") && focus) {
    card.append(fields(focus));
    card.append(hashes(focus));
    if (view.receipts.length > 1) card.append(chain(view, focus.id));
    card.append(advanced(view, focus));
  } else card.append(advanced(view, null));
  return card;
}

function verdictGlance(word: string, note: string, id?: string): HTMLElement {
  return glanceBlock(word, note, id);
}

function glance(view: VerificationView, id: string): HTMLElement {
  const word = view.tone === "verified" ? "Verified" : view.tone === "unknown_issuer" ? "Unknown" : "Invalid";
  return glanceBlock(word, plainReason(view), id || "No receipt shown");
}

function glanceBlock(word: string, note: string, id?: string): HTMLElement {
  const bad = word === "Tampered" || word === "Invalid" || word === "Rejected";
  const wait = word === "Unknown" || word === "Pending" || word === "HAPS only";
  const tone = bad ? "glance-bad" : wait ? "glance-wait" : "glance-ok";
  const node = h("div", `glance ${tone}`, [
    h("div", "glance-mark", [statusIcon(word)], { "aria-hidden": "true" }),
    h("p", "glance-word", [word], { id: "verdict", tabindex: "-1" }),
    h("p", "glance-note", [note]),
  ]);
  node.dataset.status = word.toLowerCase();
  if (id) node.append(h("p", "receipt-id", [id]));
  return node;
}

function fields(receipt: Receipt): HTMLElement {
  const rows: Array<[string, string]> = [
    ["Case", receipt.caseRef],
    ["Action", receipt.action],
    ["Result", resultLabel(receipt.result)],
    ["Agent", `${receipt.agentId} · ${receipt.agentRole}`],
  ];
  const list = h("dl", "fields");
  for (const [label, value] of rows) list.append(h("div", "field", [h("dt", "", [label]), h("dd", "", [value])]));
  return list;
}

function hashes(receipt: Receipt): HTMLElement {
  const block = h("div", "hashes");
  block.append(hashRow("Args", receipt.argsHash), hashRow("Action", receipt.actionHash), hashRow("Payload", receipt.payloadHash));
  return block;
}

function hashRow(label: string, value: string): HTMLElement {
  const copy = el("button", { type: "button", class: "btn btn-ghost btn-sm" });
  copy.textContent = "Copy";
  copy.setAttribute("aria-label", `Copy ${label.toLowerCase()} hash`);
  copy.addEventListener("click", () => {
    copyText(value, "Copied.");
    flash(copy, "Copied");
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
      h("div", "field", [h("dt", "", ["Firm"]), h("dd", "", [publicFirm(receipt.firmLabel)])]),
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
  const row = h("div", "chain", [], { role: "group", "aria-label": "Receipts in this chain" });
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

function verdictLine(): string {
  if (state.linkBroken) return "This link does not contain a record this page can read.";
  if (state.decision) return decisionWhy(state.decision);
  if (state.view) return plainReason(state.view);
  if (state.mode === "paste" && !state.submitted) return "Paste a link, or try the fixture.";
  return "Checking the signature.";
}

function verdictWord(check: DecisionCheck): "Valid" | "Invalid" | "Tampered" | "Revoked" | "Rejected" | "HAPS only" {
  if (check.errors.includes("haps_only")) return "HAPS only";
  if (check.errors.includes("same_party")) return "Rejected";
  if (check.record && (check.record.revokeStatus === "revoked" || check.record.result === "revoked") && check.ok) return "Revoked";
  if (check.errors.includes("sample_key") || check.errors.includes("expired")) return "Invalid";
  if (!check.ok || !check.record) return "Tampered";
  return "Valid";
}

function decisionWhy(check: DecisionCheck): string {
  if (check.errors.includes("sample_key")) return "Invalid. The fixture key is not a production signer.";
  if (check.errors.includes("expired")) return "Invalid. This record is outside its time window. It is not Valid.";
  if (check.errors.includes("haps_only")) {
    return "This file is not a GatePass record. The page cannot check permission or revoke from it.";
  }
  if (check.errors.includes("same_party")) {
    const extra = check.errors.includes("args_mismatch") ? " The supplied arguments do not match the signed record." : "";
    return `Rejected. The requester and the approver are the same party. A matching signature does not make that approval valid.${extra}`;
  }
  if (!check.ok || !check.record) {
    if (check.errors.includes("args_mismatch")) return "Tampered. The arguments do not match the signed record. Facts withheld.";
    if (check.errors.includes("revoked")) return "Revoked. The signature still matches. This authority no longer stands.";
    return "Tampered. The signature does not match. Facts withheld.";
  }
  if (check.record.revokeStatus === "revoked" || check.record.result === "revoked") {
    const sample = check.record.synthetic ? " Fixture. The public test key signed it." : "";
    return `Revoked. The signature still matches. This authority no longer stands.${sample}`;
  }
  const sample = check.record.synthetic ? " Fixture. The public test key signed it." : "";
  return `Valid. Arguments bound. Not revoked.${sample} Send the link. The other person sees this same check.`;
}

function plainReason(view: VerificationView): string {
  if (view.tone === "verified") {
    return view.receipts.some((receipt) => receipt.result === "revoked")
      ? "Revoked. The signature still matches. This authority no longer stands."
      : "Verified. Arguments bound. Not revoked.";
  }
  if (view.tone === "unknown_issuer") return "The signature is valid. This build does not recognize the signer.";
  if (view.errors.includes("expired")) return "Invalid. The signature matches. This permit has expired, so it is not Valid.";
  if (view.errors.includes("sample_key")) return "Invalid. The fixture key is not a production signer.";
  if (view.errors.includes("not_json") || view.errors.includes("schema_invalid")) return "This is not a record this page can check. Facts are withheld.";
  if (view.errors.includes("payload_too_large")) return "That payload is too large to check here.";
  if (view.errors.includes("chain_broken")) return "These receipts do not link. A middle entry was changed, so the facts are withheld.";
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

function humanResult(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function publicFirm(label: string): string {
  return publicSampleFirm(label);
}

function publicPlaybook(id: string, version: string): string {
  return publicSamplePlaybook(id, version) ?? `${id} ${version}`;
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

function recordkeepingRows(record: DecisionRecordDoc): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  if (record.modelVersion) rows.push(["Model", record.modelVersion]);
  if (record.promptHash) rows.push(["Prompt hash", shortHash(record.promptHash)]);
  if (record.outputHash) rows.push(["Output hash", shortHash(record.outputHash)]);
  if (rows.length === 0) rows.push(["Note", "Model version and prompt or output hashes were not on this record."]);
  return rows;
}

function loadShared(): void {
  if (!location.hash.startsWith("#gp=")) return;
  state.arrivedByLink = true;
  const text = payloadFromHash(location.hash);
  state.mode = "paste";
  if (!text) {
    state.linkBroken = true;
    state.paste = "";
    state.submitted = false;
    state.decision = null;
    state.view = null;
    return;
  }
  state.paste = text;
  state.submitted = true;
  inspect(text.trim() || " ");
  state.focusId = undefined;
  state.motion = state.decision ? (state.decision.ok ? "is-in" : "is-bad") : state.view?.tone === "rejected" ? "is-bad" : "is-in";
}

function watchDrops(): void {
  document.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    document.querySelector(".paste")?.classList.add("is-drop");
  });
  document.addEventListener("dragleave", () => {
    document.querySelector(".paste")?.classList.remove("is-drop");
  });
  document.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    event.preventDefault();
    document.querySelector(".paste")?.classList.remove("is-drop");
    takeFile(file);
  });
}

function watchKeys(): void {
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest(".modes")) return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const index = MODES.findIndex((item) => item[1] === state.mode);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % MODES.length;
    if (event.key === "ArrowLeft") next = (index - 1 + MODES.length) % MODES.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = MODES.length - 1;
    const mode = MODES[next]?.[1];
    if (!mode) return;
    selectMode(mode);
    document.querySelector<HTMLButtonElement>(`#mode-${mode}`)?.focus();
  });
}

function takeFile(file: File): void {
  const reader = new FileReader();
  reader.onload = () => {
    const text = typeof reader.result === "string" ? reader.result : "";
    state.mode = "paste";
    state.paste = text;
    state.submitted = true;
    state.loading = false;
    state.linkBroken = false;
    inspect(text.trim() || " ");
    state.focusId = undefined;
    state.motion = state.decision ? (state.decision.ok ? "is-in" : "is-bad") : state.view?.tone === "rejected" ? "is-bad" : "is-in";
    renderPanel();
  };
  reader.onerror = () => {
    state.mode = "paste";
    state.submitted = true;
    state.decision = null;
    state.view = verifyPayload(" ");
    state.motion = "is-bad";
    renderPanel();
    toast("That file could not be read.");
  };
  reader.readAsText(file);
}

function copyText(text: string, ok: string): void {
  const clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    fallbackCopy(text, ok);
    return;
  }
  void clipboard.writeText(text).then(
    () => toast(ok),
    () => fallbackCopy(text, ok),
  );
}

function fallbackCopy(text: string, ok: string): void {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("aria-label", "Text to copy");
  area.style.position = "fixed";
  area.style.left = "-999px";
  document.body.append(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  toast(copied ? ok : "Copy is blocked in this browser. Select the link from the address bar.");
}

function flash(button: HTMLButtonElement, label: string): void {
  const previous = button.dataset.label ?? button.textContent ?? label;
  if (!button.dataset.label) button.dataset.label = previous;
  button.textContent = label;
  window.setTimeout(() => {
    if (button.textContent === label) button.textContent = button.dataset.label ?? previous;
  }, 1600);
}

function toast(message: string): void {
  document.querySelector(".toast")?.remove();
  const node = h("div", "toast", [message], { role: "status" });
  document.body.append(node);
  window.setTimeout(() => node.remove(), 2800);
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
  const links: Array<[string, string, string]> = [
    ["Home", "https://usegatepass.com/", "home"],
    ["Approve", "https://usegatepass.com/approve/", "approve"],
    ["Verify", "https://verify.usegatepass.com/", "verify"],
    ["Guard", "https://usegatepass.com/guard/", "guard"],
    ["Trust", "https://usegatepass.com/trust/", "trust"],
    ["GitHub", "https://github.com/Swap-neil-spec/gatepass", "github"],
    ["Request access", "https://signup.usegatepass.com/", "signup"],
  ];
  for (const [label, href, id] of links) {
    const a = h("a", "", [label], { href });
    if (id === "verify") a.setAttribute("aria-current", "page");
    nav.append(a);
  }
  return nav;
}
