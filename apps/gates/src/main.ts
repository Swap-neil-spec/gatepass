import { verify, type VerifyResult } from "gatepass-verify";
import narrow from "../../../gatepass-verify/fixtures/keel/narrow.json";
import equal from "../../../gatepass-verify/fixtures/keel/equal.json";
import widened from "../../../gatepass-verify/fixtures/keel/widened.json";
import revoked from "../../../gatepass-verify/fixtures/keel/revoked-parent.json";
import expired from "../../../gatepass-verify/fixtures/keel/expired.json";
import pending from "../../../gatepass-verify/fixtures/keel/pending.json";
import denied from "../../../gatepass-verify/fixtures/keel/denied.json";
import tampered from "../../../gatepass-verify/fixtures/keel/tampered-binding.json";
import hapsValid from "../../../gatepass-verify/fixtures/haps/valid.json";
import hapsExpired from "../../../gatepass-verify/fixtures/haps/expired.json";
import actionAllowed from "../../../gatepass-verify/fixtures/action/published/001-allowed.json";
import actionBlocked from "../../../gatepass-verify/fixtures/action/published/002-blocked.json";
import flight from "../../../gatepass-verify/fixtures/afr/published/flight.jsonl?raw";
import flightKey from "../../../gatepass-verify/fixtures/afr/published/signing.pub?raw";
import { clear, el, statusIcon } from "./dom.js";
import { mandateFromBundle, type MandateNode } from "./model/mandate.js";
import { chainState, verdictRows, type ChainState } from "./model/present.js";
import { timelineFromReceipts, type GateCard, type TimelineSource } from "./model/timeline.js";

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

function paint(): void {
  clear(main!);
  main!.append(
    el("p", { class: "banner" }, "Sample data. These receipts are fixtures, not live approvals."),
    el("h1", {}, "Gates"),
    el(
      "p",
      { class: "lede" },
      "Consent gates and decision gates, with the same verdicts the gatepass-verify command returns.",
    ),
    tabList(),
    panel(),
  );
}

function tabList(): HTMLElement {
  const list = el("div", { class: "tabs", role: "tablist", "aria-label": "Gate views" });
  for (const tab of tabs) {
    const selected = view === tab.id;
    const button = el("button", {
      type: "button",
      role: "tab",
      id: `tab-${tab.id}`,
      "aria-controls": `panel-${tab.id}`,
      "aria-selected": selected ? "true" : "false",
      tabindex: selected ? "0" : "-1",
    }, tab.label);
    button.addEventListener("click", () => {
      view = tab.id;
      paint();
      document.getElementById(`tab-${tab.id}`)?.focus();
    });
    button.addEventListener("keydown", (event) => onTabKey(event, tab.id));
    list.append(button);
  }
  return list;
}

function onTabKey(event: KeyboardEvent, id: string): void {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  let next = index;
  if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
  else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = tabs.length - 1;
  else return;
  event.preventDefault();
  const target = tabs[next];
  if (!target) return;
  view = target.id;
  paint();
  document.getElementById(`tab-${target.id}`)?.focus();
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
  });
  if (cards.length === 0) {
    panelNode.append(stateBlock("empty", "Nothing to show", "No sample gates are loaded."));
    return panelNode;
  }
  const stack = el("div", { class: "stack" });
  for (const card of cards) stack.append(gateCard(card));
  panelNode.append(stack);
  return panelNode;
}

function gateCard(card: GateCard): HTMLElement {
  const args = el("dl", { class: "args" });
  for (const line of card.args) {
    args.append(el("dt", {}, line.name), el("dd", {}, line.value));
  }
  return el(
    "article",
    { class: "card" },
    el(
      "div",
      { class: "card-top" },
      el("div", {}, el("p", { class: "kind" }, card.kindLabel), el("h2", {}, card.title)),
      status(card.status, card.statusLabel),
    ),
    el("dl", { class: "meta" }, el("dt", {}, card.whoLabel), el("dd", {}, card.who), el("dt", {}, "Checked at"), el("dd", {}, card.checkedAt)),
    args,
    el("p", { class: "note" }, `Verifier: ${card.verdictLabel}. ${card.note}`),
  );
}

function mandatePanel(): HTMLElement {
  const panelNode = el("section", {
    class: "panel",
    id: "panel-mandate",
    role: "tabpanel",
    "aria-labelledby": "tab-mandate",
  });
  const row = el("div", { class: "row" });
  for (const tree of trees) {
    const button = el("button", {
      type: "button",
      class: "action",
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
    panelNode.append(stateBlock("empty", "No mandate loaded", "Choose a sample mandate."));
    return panelNode;
  }
  const roots = mandateFromBundle(chosen.raw, KEEL_NOW);
  const forest = el("div", { class: "tree" });
  if (roots.length === 0) {
    forest.append(stateBlock("empty", "No mandate loaded", "This sample has no parent and child permits."));
  }
  for (const root of roots) forest.append(mandateNode(root));
  panelNode.append(forest);
  return panelNode;
}

function mandateNode(node: MandateNode): HTMLElement {
  const classes = ["node"];
  if (node.relation === "widened") classes.push("node-widened");
  if (node.revoked) classes.push("node-revoked");
  const tone = node.relation === "widened" ? "widened" : node.revoked ? "revoked" : node.expired ? "expired" : "approved";
  const scope = el("ul", { class: "scope" });
  for (const line of node.scope) {
    const item = el("li", {}, line);
    scope.append(item);
  }
  const box = el(
    "article",
    { class: classes.join(" ") },
    el(
      "div",
      { class: "node-top" },
      el("div", {}, el("p", { class: "kind" }, node.id), el("h2", {}, node.title)),
      status(tone, node.statusLabel),
    ),
    scope,
    el("p", { class: "note" }, node.relationLabel),
  );
  if (node.children.length > 0) {
    const kids = el("div", { class: "children" });
    for (const child of node.children) kids.append(mandateNode(child));
    box.append(kids);
  }
  return box;
}

function verifierPanel(): HTMLElement {
  const panelNode = el("section", {
    class: "panel",
    id: "panel-verifier",
    role: "tabpanel",
    "aria-labelledby": "tab-verifier",
  });
  const input = el("textarea", {
    id: "receipt",
    "aria-label": "Receipt JSON",
  }) as HTMLTextAreaElement;
  input.value = draft;
  input.placeholder = "Paste a receipt here, or choose a file.";
  input.addEventListener("input", () => {
    draft = input.value;
  });
  const file = document.createElement("input");
  file.type = "file";
  file.id = "receipt-file";
  file.accept = "application/json,.json,.jsonl,text/plain";
  file.addEventListener("change", () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    void readFile(chosen);
  });
  const drop = el("div", { class: "drop" });
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    const chosen = event.dataTransfer?.files?.[0];
    if (!chosen) {
      phase = { name: "error", message: "The drop did not include a file." };
      paint();
      return;
    }
    void readFile(chosen);
  });
  const verifyButton = el("button", { type: "button", class: "action" }, "Verify");
  verifyButton.addEventListener("click", () => {
    void runText(draft, "the local clock");
  });
  const sample = el("button", { type: "button", class: "action" }, "Check sample flight log");
  sample.addEventListener("click", () => {
    draft = flight;
    void runText(flight, "the sample log", { keys: { afr: flightKey } });
  });
  const fileLabel = el("label", { class: "file" }, "Receipt file");
  fileLabel.append(file);
  drop.append(
    el("p", { class: "kind" }, "Receipt"),
    el("p", {}, "Drop a file, choose one, or paste. Checking stays in this browser."),
    fileLabel,
    el("div", { class: "row" }, verifyButton, sample),
    input,
  );
  panelNode.append(drop, phaseBlock());
  return panelNode;
}

function phaseBlock(): HTMLElement {
  if (phase.name === "empty") {
    return stateBlock("empty", "Nothing checked yet", "Drop or paste a receipt. No verdict is shown until you verify.");
  }
  if (phase.name === "loading") {
    return stateBlock("loading", "Checking", "Reading the receipt.");
  }
  if (phase.name === "error") {
    return stateBlock("error", "Could not verify", phase.message);
  }
  return resultBlock(phase.result, phase.chain, phase.when);
}

function resultBlock(result: VerifyResult, chain: ChainState, when: string): HTMLElement {
  const rows = verdictRows(result);
  const list = el("div", { class: "results" });
  list.append(
    el(
      "div",
      { class: "card" },
      el("div", { class: "result-top" }, el("h2", {}, "Results"), status(chain.state, chain.label)),
      el("p", { class: "note" }, `Checked at ${when}. ${rows.length} records.`),
    ),
  );
  for (const row of rows) {
    const mark = row.passed ? "Pass" : "Fail";
    list.append(
      el(
        "article",
        { class: "card" },
        el(
          "div",
          { class: "result-top" },
          el("div", {}, el("p", { class: "kind" }, row.format), el("h2", {}, row.id)),
          status(row.passed ? "approved" : "tampered", row.label),
        ),
        el("p", { class: row.passed ? "passfail pass" : "passfail fail" }, mark),
        el("p", { class: "note" }, row.summary),
      ),
    );
  }
  return list;
}

function stateBlock(tone: string, title: string, message: string): HTMLElement {
  return el(
    "div",
    { class: "state", role: tone === "error" ? "alert" : "status", "aria-busy": tone === "loading" ? "true" : "false" },
    status(tone, title),
    el("p", { class: "note" }, message),
  );
}

function status(tone: string, label: string): HTMLElement {
  return el("span", { class: `status status-${tone}` }, statusIcon(tone), el("span", {}, label));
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
  await Promise.resolve();
  if (text.trim().length === 0) {
    phase = { name: "error", message: "The receipt is empty." };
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
