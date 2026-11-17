import { verify } from "gatepass-verify";
import { isPaletteShortcut, pushToast, shortcutHint, startSection, useCaseById, useCaseSection } from "@gatepass/ui";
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
import { clear } from "./dom.js";
import { bindTabKeys } from "./keys.js";
import { mandateFromBundle, type MandateNode } from "./model/mandate.js";
import { chainState } from "./model/present.js";
import { timelineFromReceipts, type GateCard, type TimelineSource } from "./model/timeline.js";
import { openPalette } from "./palette-dom.js";
import { paletteCommands, type PaletteCommand } from "./palette.js";
import { formatRoute, makeRoute, parseRoute, sameRoute, type AppRoute } from "./route.js";
import { bindThemeButton, paintThemeButton, THEME_KEY } from "./theme.js";
import { recordDomId, renderMandate, renderTabs, renderTimeline, renderVerifier, type VerifierPhase } from "./view.js";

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

const tabs = [
  { id: "start", label: "Start" },
  { id: "timeline", label: "Timeline" },
  { id: "mandate", label: "Permissions" },
  { id: "verifier", label: "Check" },
];

const app = document.querySelector("#app");
if (!app || !(app instanceof HTMLElement)) throw new Error("missing app");
const root = app;

const cards = timelineFromReceipts(timelineSources);
let route = parseRoute(location.hash);
let phase: VerifierPhase = { name: "empty" };
let draft = "";
let focusId: string | null = null;

const themeButton = document.querySelector("#theme-toggle");
if (themeButton instanceof HTMLButtonElement) {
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

const commandKbd = document.querySelector("#command-kbd");
if (commandKbd) commandKbd.textContent = shortcutHint(navigator.platform);

document.querySelector("#command-button")?.addEventListener("click", () => {
  showPalette();
});
document.querySelector("#check-sample")?.addEventListener("click", () => {
  draft = flight;
  void runText(flight, "the sample log", { keys: { afr: flightKey } });
});

window.addEventListener("keydown", (event) => {
  if (!isPaletteShortcut(event)) return;
  event.preventDefault();
  showPalette();
});

window.addEventListener("popstate", () => {
  route = parseRoute(location.hash);
  paint();
});

window.addEventListener("hashchange", () => {
  const next = parseRoute(location.hash);
  if (sameRoute(next, route)) return;
  route = next;
  paint();
});

  document.addEventListener("paste", (event) => {
  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (!text.trim()) return;
  event.preventDefault();
  draft = text;
  void runText(text, "the local clock");
});

let dragDepth = 0;
document.addEventListener("dragenter", (event) => {
  if (!hasFiles(event)) return;
  dragDepth += 1;
  document.body.classList.add("is-dropping");
});
document.addEventListener("dragover", (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
});
document.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) document.body.classList.remove("is-dropping");
});
document.addEventListener("drop", (event) => {
  dragDepth = 0;
  document.body.classList.remove("is-dropping");
  const chosen = event.dataTransfer?.files?.[0];
  if (!chosen) return;
  event.preventDefault();
  void readFile(chosen);
});

function hasFiles(event: DragEvent): boolean {
  return [...(event.dataTransfer?.types ?? [])].includes("Files");
}

function paint(): void {
  clear(root);
  const tabCurrent = route.view === "usecase" ? "start" : route.view;
  const tabList = renderTabs(document, tabs, tabCurrent, (id) => {
    if (id === "start" || id === "timeline" || id === "mandate" || id === "verifier") {
      focusId = `tab-${id}`;
      go({ view: id });
    }
  });
  bindTabKeys([...tabList.querySelectorAll<HTMLButtonElement>('[role="tab"]')], (index) => {
    const tab = tabs[index];
    if (!tab) return;
    if (tab.id === "start" || tab.id === "timeline" || tab.id === "mandate" || tab.id === "verifier") {
      focusId = `tab-${tab.id}`;
      go({ view: tab.id });
    }
  });
  const body = panel();
  if (!body.id) body.id = `panel-${tabCurrent}`;
  root.append(tabList, body);
  const titles: Record<AppRoute["view"], string> = {
    start: "Start",
    timeline: "Timeline",
    mandate: "Permissions",
    verifier: "Check a record",
    usecase: useCaseById(route.usecase).title,
  };
  document.title = `${titles[route.view]} · Gates`;
  document.documentElement.setAttribute("data-route", route.view === "start" ? "start" : "inner");
  const startCta = document.querySelector("#start-cta");
  if (startCta instanceof HTMLElement) startCta.hidden = route.view !== "start";
  if (route.view === "timeline" && route.record) {
    const card = document.getElementById(recordDomId(route.record));
    const details = card?.querySelector("details");
    if (details) details.open = true;
    card?.scrollIntoView({ block: "start" });
  }
  if (focusId) {
    document.getElementById(focusId)?.focus();
    focusId = null;
  }
}

function panel(): HTMLElement {
  if (route.view === "start") return startSection(document);
  if (route.view === "usecase") {
    return useCaseSection(document, useCaseById(route.usecase), () => {
      draft = flight;
      void runText(flight, "the sample log", { keys: { afr: flightKey } });
    });
  }
  if (route.view === "mandate") {
    const chosen = trees.find((tree) => tree.id === route.tree);
    const nodes: MandateNode[] = chosen ? mandateFromBundle(chosen.raw, KEEL_NOW) : [];
    return renderMandate(document, trees, route.tree, nodes, (id) => {
      go({ view: "mandate", tree: id, record: null });
    });
  }
  if (route.view === "verifier") {
    return renderVerifier(document, phase, draft, {
      onDraft: (value) => {
        draft = value;
      },
      onFile: (file) => {
        void readFile(file);
      },
      onVerify: () => {
        void runText(draft, "the local clock");
      },
      onSample: () => {
        draft = flight;
        void runText(flight, "the sample log", { keys: { afr: flightKey } });
      },
    });
  }
  return renderTimeline(document, cards, rawForCard, recordLink, route.record);
}

function go(partial: Partial<AppRoute> & Pick<AppRoute, "view">, mode: "push" | "replace" = "push"): void {
  const next = makeRoute({ tree: route.tree, usecase: route.usecase, ...partial });
  const changed = !sameRoute(next, route);
  route = next;
  const hash = formatRoute(route);
  if (location.hash !== hash) {
    const url = `${location.pathname}${location.search}${hash}`;
    if (mode === "push" && changed) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }
  paint();
}

function rawForCard(card: GateCard): unknown {
  const source = timelineSources.find((item) => card.id === item.id || card.id.startsWith(`${item.id}:`));
  if (!source || !isRecord(source.raw) || !Array.isArray(source.raw["permits"])) return source?.raw ?? null;
  const permitId = card.id.slice(source.id.length + 1);
  const permit = source.raw["permits"].find((item) => isRecord(item) && item["id"] === permitId);
  return permit ?? source.raw;
}

function recordLink(id: string): string {
  const url = new URL(location.href);
  url.hash = formatRoute(makeRoute({ view: "timeline", tree: route.tree, usecase: route.usecase, record: id }));
  return url.toString();
}

function showPalette(): void {
  if (document.querySelector(".gp-palette")) return;
  const commands = paletteCommands(cards.map((card) => ({
    id: card.id,
    title: card.title,
    statusLabel: card.status === "approved" ? "Valid" : card.statusLabel,
  })));
  openPalette(document, commands, (command) => {
    void runCommand(command);
  });
}

async function runCommand(command: PaletteCommand): Promise<void> {
  if (command.id === "start") go({ view: "start" });
  else if (command.id === "timeline") go({ view: "timeline", tree: route.tree, record: null });
  else if (command.id.startsWith("use:")) go({ view: "usecase", usecase: command.id.slice("use:".length) });
  else if (command.id === "mandate") go({ view: "mandate", tree: route.tree || "widened", record: null });
  else if (command.id === "mandate:widened") go({ view: "mandate", tree: "widened", record: null });
  else if (command.id === "mandate:revoked") go({ view: "mandate", tree: "revoked", record: null });
  else if (command.id === "verifier") go({ view: "verifier", tree: route.tree, record: null });
  else if (command.id === "verify") {
    if (draft.trim().length === 0) {
      focusId = "receipt";
      go({ view: "verifier", tree: route.tree, record: null });
      return;
    }
    await runText(draft, "the local clock");
  } else if (command.id === "paste") await pasteAndVerify();
  else if (command.id === "sample") {
    draft = flight;
    await runText(flight, "the sample log", { keys: { afr: flightKey } });
  } else if (command.id === "theme") {
    if (themeButton instanceof HTMLButtonElement) themeButton.click();
  } else if (command.id === "copy-link") {
    const link = new URL(location.href);
    link.hash = formatRoute(route);
    try {
      await navigator.clipboard.writeText(link.toString());
      pushToast(document, "Copied");
    } catch {
      pushToast(document, "Copy failed");
    }
  } else if (command.id === "approval") location.href = "./approval.html";
  else if (command.id === "evidence") location.href = "./evidence.html";
  else if (command.id.startsWith("record:")) {
    const id = command.id.slice("record:".length);
    go({ view: "timeline", tree: route.tree, record: id });
  }
}

async function pasteAndVerify(): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      pushToast(document, "Clipboard is empty");
      focusId = "receipt";
      go({ view: "verifier", tree: route.tree, record: null });
      return;
    }
    draft = text;
    await runText(text, "the local clock");
  } catch {
    pushToast(document, "Clipboard is not available. Paste into the receipt field.");
    focusId = "receipt";
    go({ view: "verifier", tree: route.tree, record: null });
  }
}

async function readFile(file: File): Promise<void> {
  phase = { name: "loading" };
  go({ view: "verifier", tree: route.tree, record: null });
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
  const entering = route.view !== "verifier";
  route = makeRoute({ view: "verifier", tree: route.tree, usecase: route.usecase });
  phase = { name: "loading", submitted: text };
  const hash = formatRoute(route);
  if (location.hash !== hash) {
    const url = `${location.pathname}${location.search}${hash}`;
    if (entering) history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }
  paint();
  await new Promise((resolve) => {
    window.setTimeout(resolve, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
  });
  if (text.trim().length === 0) {
    phase = { name: "error", message: "The record is empty. Paste one, choose a file, or use Check the sample record." };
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
  phase = { name: "result", result, chain: chainState(result), when, submitted: text };
  focusId = "panel-verifier";
  paint();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

if (!location.hash) history.replaceState(null, "", `${location.pathname}${location.search}#start`);
route = parseRoute(location.hash);
paint();
