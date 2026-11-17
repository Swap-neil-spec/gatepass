import { verify, type VerifyResult } from "gatepass-verify";
import actionAllowed from "../../../gatepass-verify/fixtures/action/published/001-allowed.json";
import actionBlocked from "../../../gatepass-verify/fixtures/action/published/002-blocked.json";
import flight from "../../../gatepass-verify/fixtures/afr/published/flight.jsonl?raw";
import flightKey from "../../../gatepass-verify/fixtures/afr/published/signing.pub?raw";
import hapsExpired from "../../../gatepass-verify/fixtures/haps/expired.json";
import hapsValid from "../../../gatepass-verify/fixtures/haps/valid.json";
import denied from "../../../gatepass-verify/fixtures/keel/denied.json";
import equal from "../../../gatepass-verify/fixtures/keel/equal.json";
import expired from "../../../gatepass-verify/fixtures/keel/expired.json";
import narrow from "../../../gatepass-verify/fixtures/keel/narrow.json";
import pending from "../../../gatepass-verify/fixtures/keel/pending.json";
import revoked from "../../../gatepass-verify/fixtures/keel/revoked-parent.json";
import tampered from "../../../gatepass-verify/fixtures/keel/tampered-binding.json";
import widened from "../../../gatepass-verify/fixtures/keel/widened.json";
import { renderNotice } from "./copy.js";
import { clear, clipMiddle, el, icon, statusIcon } from "./dom.js";
import { bindTabKeys } from "./keys.js";
import { mandateFromBundle, type MandateNode, type ScopeItem } from "./model/mandate.js";
import { chainState, formatLabel, verdictRows, type ChainState } from "./model/present.js";
import { timelineFromReceipts, type ArgLine, type GateCard, type TimelineSource } from "./model/timeline.js";
import { bindThemeButton, paintThemeButton, THEME_KEY } from "./theme.js";

const KEEL_NOW = "2026-06-01T00:00:00Z";
const HAPS_FRESH = "2026-01-09T00:01:00Z";
const HAPS_LATE = "2026-01-09T00:03:00Z";

const timelineSources: TimelineSource[] = [
  { id: "haps-fresh", raw: hapsValid, now: HAPS_FRESH },
  { id: "haps-late", raw: hapsExpired, now: HAPS_LATE },
  { id: "pending", raw: pending, now: KEEL_NOW },
  { id: "denied", raw: denied, now: KEEL_NOW },
  { id: "narrow", raw: narrow, now: KEEL_NOW },
  { id: "blocked", raw: actionBlocked, now: KEEL_NOW },
  { id: "allowed", raw: actionAllowed, now: KEEL_NOW },
  { id: "revoked", raw: revoked, now: KEEL_NOW },
  { id: "widened", raw: widened, now: KEEL_NOW },
  { id: "tampered", raw: tampered, now: KEEL_NOW },
  { id: "expired", raw: expired, now: KEEL_NOW },
];

const trees = [
  { id: "narrow", label: "Narrow child", raw: narrow },
  { id: "equal", label: "Equal child", raw: equal },
  { id: "widened", label: "Widened child", raw: widened },
  { id: "revoked", label: "Revoked parent", raw: revoked },
];

type Phase =
  | { name: "empty" }
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "result"; result: VerifyResult; chain: ChainState; when: string };

const main = document.querySelector("main");
if (!main) throw new Error("missing main");
const root = main;

const cards = timelineFromReceipts(timelineSources);
let treeId = "widened";
let phase: Phase = { name: "empty" };
let view = "timeline";
let draft = "";

const tabs = [
  { id: "timeline", label: "Timeline" },
  { id: "mandate", label: "Mandate tree" },
  { id: "verifier", label: "Verifier" },
];

const themeSlot = document.querySelector("#theme-slot");
if (themeSlot) {
  const themeButton = el("button", { type: "button", class: "btn", id: "theme-toggle" }, "Theme");
  themeSlot.append(themeButton);
  const themeOptions = {
    button: themeButton,
    doc: document,
    storage: localStorage,
    prefersDark: () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  };
  bindThemeButton(themeOptions);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_KEY);
    } catch {
      stored = null;
    }
    if (stored === "light" || stored === "dark") return;
    paintThemeButton(themeOptions);
  });
}

function paint(): void {
  clear(root);
  root.append(
    el("div", { class: "page" },
      el("p", { class: "banner" }, icon("file"), "Sample data. These receipts are fixtures, not live approvals."),
      el("h1", {}, "Gates"),
      el("p", { class: "lede" }, "Consent gates and decision gates, checked with the same verdicts as the command."),
      tabList(),
      panel(),
    ),
  );
}

function tabList(): HTMLElement {
  const list = el("div", { class: "tabs", role: "tablist", "aria-label": "Gate views" });
  const buttons: HTMLButtonElement[] = [];
  for (const tab of tabs) {
    const selected = view === tab.id;
    const button = el("button", {
      type: "button",
      class: "tab",
      role: "tab",
      id: `tab-${tab.id}`,
      "aria-controls": `panel-${tab.id}`,
      "aria-selected": selected ? "true" : "false",
      tabindex: selected ? "0" : "-1",
    }, tab.label);
    button.addEventListener("click", () => selectTab(tab.id));
    buttons.push(button);
    list.append(button);
  }
  bindTabKeys(buttons, (index) => {
    const tab = tabs[index];
    if (tab) selectTab(tab.id);
  });
  return list;
}

function selectTab(id: string): void {
  view = id;
  paint();
  document.getElementById(`tab-${id}`)?.focus();
}

function panel(): HTMLElement {
  if (view === "mandate") return mandatePanel();
  if (view === "verifier") return verifierPanel();
  return timelinePanel();
}

function timelinePanel(): HTMLElement {
  const panelNode = el("section", {
    class: "panel",
    id: "panel-timeline",
    role: "tabpanel",
    "aria-labelledby": "tab-timeline",
    tabindex: "0",
  });
  if (cards.length === 0) {
    panelNode.append(stateBlock("empty"));
    return panelNode;
  }
  const list = el("ol", { class: "rail" });
  for (const card of cards) list.append(railItem(card));
  panelNode.append(list);
  return panelNode;
}

function railItem(card: GateCard): HTMLElement {
  const mark = el("div", { class: "rail-mark" },
    el("span", { class: "rail-line" }),
    el("span", { class: `rail-dot tone-${card.status}` }),
  );
  if (card.cascade) mark.append(el("span", { class: "rail-caption" }, "Revocation"));
  const item = el("li", { class: card.cascade ? "rail-item is-cascade" : "rail-item" }, mark, gateCard(card));
  return item;
}

function gateCard(card: GateCard): HTMLElement {
  return el(
    "article",
    { class: "card" },
    el("div", { class: "card-top" },
      el("div", {}, el("p", { class: "kind" }, card.kindLabel), el("h2", {}, card.title)),
      status(card.status, card.statusLabel),
    ),
    el("dl", { class: "who" }, el("dt", {}, card.whoLabel), el("dd", {}, identity(card.who, "Copy approver"))),
    el("dl", { class: "when" }, el("dt", {}, "Checked at"), el("dd", { class: "mono" }, card.checkedAt)),
    argTable(card.args),
    el("p", { class: "note" }, `Verifier: ${card.verdictLabel}. ${card.note}`),
  );
}

function argTable(args: ArgLine[]): HTMLElement {
  const table = el("div", { class: "arg-table" });
  for (const line of args) {
    const row = el("div", { class: line.changed ? "arg-row is-changed" : "arg-row" },
      el("span", { class: "arg-key" }, line.name),
      el("span", { class: "arg-val" }, line.value),
    );
    if (line.changed) row.append(el("span", { class: "flag" }, icon("widen"), "Changed"));
    else row.append(el("span", {}));
    table.append(row);
  }
  return table;
}

function mandatePanel(): HTMLElement {
  const panelNode = el("section", {
    class: "panel",
    id: "panel-mandate",
    role: "tabpanel",
    "aria-labelledby": "tab-mandate",
    tabindex: "0",
  });
  const row = el("div", { class: "filters", role: "group", "aria-label": "Sample mandates" });
  for (const tree of trees) {
    const button = el("button", {
      type: "button",
      class: "btn",
      "aria-pressed": tree.id === treeId ? "true" : "false",
    }, tree.label);
    button.addEventListener("click", () => {
      treeId = tree.id;
      paint();
    });
    row.append(button);
  }
  const chosen = trees.find((tree) => tree.id === treeId);
  panelNode.append(row);
  if (!chosen) {
    panelNode.append(stateBlock("empty"));
    return panelNode;
  }
  const roots = mandateFromBundle(chosen.raw, KEEL_NOW);
  const forest = el("div", { class: "tree" });
  if (roots.length === 0) forest.append(stateBlock("empty"));
  for (const node of roots) forest.append(mandateNode(node));
  panelNode.append(forest);
  return panelNode;
}

function mandateNode(node: MandateNode): HTMLElement {
  const classes = ["node"];
  if (node.relation === "widened") classes.push("node-widened");
  if (node.revoked) classes.push("node-revoked");
  const tone = node.relation === "widened" ? "widened" : node.revoked ? "revoked" : node.expired ? "expired" : "approved";
  const box = el("article", { class: classes.join(" ") },
    el("div", { class: "node-top" },
      el("div", { class: "record-id" },
        el("p", { class: "kind" }, node.relation === "root" ? "Parent" : "Child"),
        el("h2", {}, node.title),
        identity(node.id, "Copy permit id"),
      ),
      status(tone, node.statusLabel),
    ),
    scopeGroups(node.items),
    el("p", { class: "note" }, node.relationLabel),
  );
  if (node.children.length > 0) {
    const cascading = node.children.some((child) => child.cascade || child.revoked);
    const kids = el("div", { class: cascading ? "children is-cascade" : "children" });
    if (cascading) kids.append(el("p", { class: "cascade-label" }, icon("ban"), "Revocation"));
    for (const child of node.children) kids.append(mandateNode(child));
    box.append(kids);
  }
  return box;
}

function scopeGroups(items: ScopeItem[]): HTMLElement {
  const wrap = el("div", { class: "groups" });
  const groups = new Map<string, ScopeItem[]>();
  for (const item of items) {
    const list = groups.get(item.group) ?? [];
    list.push(item);
    groups.set(item.group, list);
  }
  for (const [group, list] of groups) {
    const chips = el("div", { class: "chips" });
    for (const item of list) {
      const chip = el("span", { class: item.added ? "chip chip-added" : "chip" }, item.value);
      if (item.added) chip.prepend(icon("plus"));
      if (item.added) chip.append(el("span", {}, "Added"));
      chips.append(chip);
    }
    wrap.append(el("div", { class: "group" }, el("p", { class: "group-label" }, group.replaceAll("_", " ")), chips));
  }
  return wrap;
}

function verifierPanel(): HTMLElement {
  const panelNode = el("section", {
    class: "panel",
    id: "panel-verifier",
    role: "tabpanel",
    "aria-labelledby": "tab-verifier",
    tabindex: "0",
  });
  const input = el("textarea", { id: "receipt" }) as HTMLTextAreaElement;
  input.value = draft;
  input.addEventListener("input", () => {
    draft = input.value;
  });
  const file = document.createElement("input");
  file.type = "file";
  file.id = "receipt-file";
  file.className = "visually-hidden";
  file.tabIndex = -1;
  file.accept = "application/json,.json,.jsonl,text/plain";
  file.addEventListener("change", () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    void readFile(chosen);
  });
  const choose = el("button", { type: "button", class: "btn" }, icon("file"), "Choose file");
  choose.addEventListener("click", () => file.click());
  const verifyButton = el("button", { type: "button", class: "btn btn-primary" }, "Verify");
  verifyButton.addEventListener("click", () => {
    void runText(draft, "the local clock");
  });
  const sample = el("button", { type: "button", class: "btn" }, "Check sample flight log");
  sample.addEventListener("click", () => {
    draft = flight;
    void runText(flight, "the sample log", { keys: { afr: flightKey } });
  });
  const drop = el("div", { class: "drop" });
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
    drop.classList.add("is-hot");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("is-hot"));
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    drop.classList.remove("is-hot");
    const chosen = event.dataTransfer?.files?.[0];
    if (!chosen) {
      phase = { name: "error", message: "The drop did not include a file." };
      paint();
      return;
    }
    void readFile(chosen);
  });
  drop.append(
    el("p", { class: "kind" }, "Receipt"),
    el("p", {}, "Drop a file here, or choose one. Checking stays in this browser."),
    choose,
    file,
    el("label", { class: "field", for: "receipt" }, el("span", {}, "Paste receipt"), input),
    el("div", { class: "row" }, verifyButton, sample),
  );
  panelNode.append(drop, phaseBlock());
  return panelNode;
}

function phaseBlock(): HTMLElement {
  if (phase.name === "empty" || phase.name === "loading") return stateBlock(phase.name);
  if (phase.name === "error") return stateBlock("error", phase.message);
  return resultBlock(phase.result, phase.chain, phase.when);
}

function resultBlock(result: VerifyResult, chain: ChainState, when: string): HTMLElement {
  const rows = verdictRows(result);
  const passed = rows.filter((row) => row.passed).length;
  const list = el("div", { class: "results" });
  list.append(
    el("div", { class: "card" },
      el("div", { class: "result-top" },
        el("div", {}, el("p", { class: "kind" }, "Summary"), el("h2", {}, "Results")),
        status(chain.state, chain.label),
      ),
      el("p", { class: "summary-counts" }, `${passed} passed, ${rows.length - passed} failed, ${rows.length} records. Checked at ${when}.`),
    ),
  );
  for (const row of rows) {
    const mark = row.passed ? "Pass" : "Fail";
    list.append(
      el("article", { class: "card" },
        el("div", { class: "result-top" },
          el("div", { class: "record-id" },
            el("p", { class: "kind" }, formatLabel(row.format)),
            el("h3", {}, clipMiddle(row.id)),
            identity(row.id, "Copy record id"),
          ),
          status(row.passed ? "approved" : "tampered", row.label),
        ),
        el("p", { class: row.passed ? "passfail pass" : "passfail fail" }, statusIcon(row.passed ? "approved" : "denied"), mark),
        el("p", { class: "note" }, row.summary),
      ),
    );
  }
  return list;
}

function stateBlock(phaseName: "empty" | "loading" | "error", detail?: string): HTMLElement {
  const notice = renderNotice(document, phaseName, detail);
  const title = notice.querySelector("h2");
  if (title) title.prepend(statusIcon(phaseName));
  return notice;
}

function status(tone: string, label: string): HTMLElement {
  return el("span", { class: `status status-${tone}` }, statusIcon(tone), el("span", {}, label));
}

function identity(value: string, label: string): HTMLElement {
  const text = el("span", { class: "clip mono", title: value }, clipMiddle(value));
  const button = el("button", { type: "button", class: "copy", "aria-label": label }, "Copy");
  button.addEventListener("click", () => {
    void copyValue(value, button);
  });
  return el("div", { class: "identity" }, text, button);
}

async function copyValue(value: string, button: HTMLButtonElement): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy failed";
  }
  window.setTimeout(() => {
    button.textContent = "Copy";
  }, 1400);
}

async function readFile(file: File): Promise<void> {
  phase = { name: "loading" };
  paint();
  try {
    const text = await file.text();
    draft = text;
    await runText(text, "the local clock");
  } catch {
    phase = { name: "error", message: "The file could not be read." };
    paint();
  }
}

async function runText(
  text: string,
  when: string,
  options: { keys?: Record<string, string> } = {},
): Promise<void> {
  phase = { name: "loading" };
  paint();
  await new Promise((resolve) => {
    window.setTimeout(resolve, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
  });
  if (text.trim().length === 0) {
    phase = { name: "error", message: "The receipt is empty. Paste the file text or choose a file." };
    paint();
    return;
  }
  const result = verify(text, options.keys ? { keys: options.keys } : {});
  if (result.error) {
    phase = { name: "error", message: result.error.message };
    paint();
    return;
  }
  if (result.records.length === 1 && result.records[0]?.format === "unknown") {
    phase = { name: "error", message: result.records[0].summary };
    paint();
    return;
  }
  phase = { name: "result", result, chain: chainState(result), when };
  paint();
}

paint();
