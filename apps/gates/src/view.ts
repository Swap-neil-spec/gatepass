import type { VerifyResult } from "gatepass-verify";
import {
  badge,
  button,
  codeView,
  copyButton,
  el,
  field,
  icon,
  toneForStatus,
  verdictStrip,
} from "@gatepass/ui";
import { renderNotice } from "./copy.js";
import { clipMiddle } from "./dom.js";
import { otherStatusLabels, stripCounts, worstVerdict } from "./model/hierarchy.js";
import type { MandateNode, ScopeItem } from "./model/mandate.js";
import { formatLabel, verdictRows, type ChainState } from "./model/present.js";
import type { ArgLine, GateCard } from "./model/timeline.js";

export function renderTabs(
  doc: Document,
  tabs: readonly { id: string; label: string }[],
  current: string,
  onSelect: (id: string) => void,
): HTMLElement {
  const list = el(doc, "div", { class: "gp-tabs", role: "tablist", "aria-label": "Gate views" });
  for (const tab of tabs) {
    const selected = current === tab.id;
    const node = el(doc, "button", {
      type: "button",
      class: "gp-tab",
      role: "tab",
      id: `tab-${tab.id}`,
      "aria-controls": `panel-${tab.id}`,
      "aria-selected": selected ? "true" : "false",
      tabindex: selected ? "0" : "-1",
    }, tab.label);
    node.addEventListener("click", () => onSelect(tab.id));
    list.append(node);
  }
  return list;
}

export function renderTimeline(
  doc: Document,
  cards: readonly GateCard[],
  rawFor: (card: GateCard) => unknown,
  linkFor: (id: string) => string,
  openRecord: string | null,
): HTMLElement {
  const panel = el(doc, "section", {
    class: "gp-panel gp-rise",
    id: "panel-timeline",
    role: "tabpanel",
    "aria-labelledby": "tab-timeline",
    tabindex: "0",
  });
  if (cards.length === 0) {
    panel.append(renderNotice(doc, "empty", "No gates are in this timeline."));
    return panel;
  }
  const counts = stripCounts(cards.map((card) => card.status));
  panel.append(verdictStrip(doc, counts));
  const extras = otherStatusLabels(cards.map((card) => ({ status: card.status, label: card.statusLabel })));
  if (extras.length > 0) {
    panel.append(el(doc, "p", { class: "gp-hint" }, `Also in this timeline: ${extras.join(", ")}.`));
  }
  const list = el(doc, "ol", { class: "gp-rail" });
  for (const card of cards) list.append(railItem(doc, card, rawFor(card), linkFor(card.id), openRecord === card.id));
  panel.append(list);
  return panel;
}

function railItem(doc: Document, card: GateCard, raw: unknown, link: string, open: boolean): HTMLElement {
  const tone = toneForStatus(card.status);
  const mark = el(doc, "div", { class: "gp-rail-mark", "aria-hidden": "true" },
    el(doc, "span", { class: card.cascade ? "gp-rail-line is-cascade" : "gp-rail-line" }),
    el(doc, "span", { class: `gp-rail-dot is-${tone}` }),
  );
  return el(doc, "li", { class: card.cascade ? "gp-rail-item is-cascade" : "gp-rail-item" }, mark, gateCard(doc, card, raw, link, open));
}

function gateCard(doc: Document, card: GateCard, raw: unknown, link: string, open: boolean): HTMLElement {
  const tone = toneForStatus(card.status);
  const label = card.status === "approved" ? "Valid" : card.statusLabel;
  const article = el(doc, "article", { class: "gp-card", id: `record-${cssId(card.id)}` });
  article.append(
    el(doc, "div", { class: "gp-card-top" },
      el(doc, "div", {}, el(doc, "p", { class: "gp-eyebrow" }, card.kindLabel), el(doc, "h2", {}, card.title)),
      badge(doc, tone, label),
    ),
    el(doc, "dl", { class: "gp-meta" },
      el(doc, "div", {}, el(doc, "dt", {}, card.whoLabel), el(doc, "dd", {}, identity(doc, card.who, "Copy approver"))),
      el(doc, "div", {}, el(doc, "dt", {}, "Checked at"), el(doc, "dd", { class: "gp-mono" }, card.checkedAt)),
    ),
    argTable(doc, card.args),
    el(doc, "p", { class: "gp-hint" }, `Verifier: ${card.verdictLabel}. ${card.note}`),
    codeView(doc, {
      id: `json-${cssId(card.id)}`,
      summary: "Show record JSON",
      code: JSON.stringify(raw, null, 2),
      open,
    }),
    el(doc, "div", { class: "gp-row" }, copyButton(doc, link, "Copy link")),
  );
  return article;
}

function argTable(doc: Document, args: ArgLine[]): HTMLElement {
  const table = el(doc, "table", { class: "gp-table" });
  table.append(
    el(doc, "caption", {}, "Arguments"),
    el(doc, "thead", {}, el(doc, "tr", {},
      el(doc, "th", { scope: "col" }, "Argument"),
      el(doc, "th", { scope: "col" }, "Value"),
      el(doc, "th", { scope: "col" }, "Compared with parent"),
    )),
  );
  const body = el(doc, "tbody");
  for (const line of args) {
    const value = el(doc, "td", { "data-label": "Value", class: looksNumeric(line.value) ? "gp-num" : "" }, line.value);
    body.append(el(doc, "tr", { class: line.changed ? "is-changed" : "" },
      el(doc, "th", { scope: "row", "data-label": "Argument" }, line.name),
      value,
      el(doc, "td", { "data-label": "Compared with parent" }, line.changed ? "Changed" : "As recorded"),
    ));
  }
  table.append(body);
  return el(doc, "div", { class: "gp-table-wrap", tabindex: "0", role: "region", "aria-label": "Arguments" }, table);
}

export function renderMandate(
  doc: Document,
  trees: readonly { id: string; label: string }[],
  treeId: string,
  nodes: readonly MandateNode[],
  onPick: (id: string) => void,
): HTMLElement {
  const panel = el(doc, "section", {
    class: "gp-panel gp-rise",
    id: "panel-mandate",
    role: "tabpanel",
    "aria-labelledby": "tab-mandate",
    tabindex: "0",
  });
  const filters = el(doc, "div", { class: "gp-filters", role: "group", "aria-label": "Sample mandates" });
  for (const tree of trees) {
    const pressed = tree.id === treeId;
    const node = button(doc, { label: tree.label, pressed, variant: "secondary" }, () => onPick(tree.id));
    filters.append(node);
  }
  panel.append(filters);
  if (nodes.length === 0) {
    panel.append(renderNotice(doc, "empty", "This sample has no permits."));
    return panel;
  }
  const forest = el(doc, "div", { class: "gp-tree" });
  for (const node of nodes) forest.append(mandateNode(doc, node));
  panel.append(forest);
  return panel;
}

function mandateNode(doc: Document, node: MandateNode): HTMLElement {
  const tone = node.relation === "widened" ? "widened" : node.revoked ? "revoked" : node.expired ? "expired" : "valid";
  const classes = ["gp-card", "gp-node"];
  if (node.relation === "widened") classes.push("is-widened");
  if (node.revoked) classes.push("is-revoked");
  const article = el(doc, "article", { class: classes.join(" ") });
  article.append(
    el(doc, "div", { class: "gp-card-top" },
      el(doc, "div", {},
        el(doc, "p", { class: "gp-eyebrow" }, node.relation === "root" ? "Parent" : "Child"),
        el(doc, "h2", {}, node.title),
        identity(doc, node.id, "Copy permit id"),
      ),
      badge(doc, tone, node.statusLabel),
    ),
    scopeGroups(doc, node.items),
    el(doc, "p", { class: "gp-hint" }, node.relationLabel),
  );
  if (node.children.length > 0) {
    const cascading = node.children.some((child) => child.cascade || child.revoked);
    const kids = el(doc, "div", { class: cascading ? "gp-children is-cascade" : "gp-children" });
    if (cascading) kids.append(el(doc, "p", { class: "gp-cascade" }, icon(doc, "ban"), "Revocation"));
    for (const child of node.children) kids.append(mandateNode(doc, child));
    article.append(kids);
  }
  return article;
}

function scopeGroups(doc: Document, items: readonly ScopeItem[]): HTMLElement {
  const wrap = el(doc, "div", { class: "gp-groups" });
  const groups = new Map<string, ScopeItem[]>();
  for (const item of items) {
    const list = groups.get(item.group) ?? [];
    list.push(item);
    groups.set(item.group, list);
  }
  for (const [group, list] of groups) {
    const chips = el(doc, "ul", { class: "gp-chips" });
    for (const item of list) {
      const chip = el(doc, "li", { class: item.added ? "gp-chip is-added" : "gp-chip" }, item.value);
      if (item.added) chip.append(el(doc, "span", {}, "Added"));
      chips.append(chip);
    }
    wrap.append(el(doc, "div", { class: "gp-group" }, el(doc, "p", { class: "gp-eyebrow" }, group.replaceAll("_", " ")), chips));
  }
  return wrap;
}

export interface VerifierPhase {
  name: "empty" | "loading" | "error" | "result";
  message?: string;
  result?: VerifyResult;
  chain?: ChainState;
  when?: string;
  submitted?: string;
}

export function renderVerifier(
  doc: Document,
  phase: VerifierPhase,
  draft: string,
  handlers: {
    onDraft: (value: string) => void;
    onFile: (file: File) => void;
    onVerify: () => void;
    onSample: () => void;
  },
): HTMLElement {
  const panel = el(doc, "section", {
    class: "gp-panel gp-rise",
    id: "panel-verifier",
    role: "tabpanel",
    "aria-labelledby": "tab-verifier",
    tabindex: "0",
  });
  const input = field(doc, {
    id: "receipt",
    label: "Paste receipt",
    hint: "Drop a file anywhere, or paste text. Checking stays in this browser.",
    multiline: true,
    value: draft,
  });
  const area = input.querySelector("textarea");
  area?.addEventListener("input", () => {
    if (area) handlers.onDraft(area.value);
  });
  const file = el(doc, "input", {
    type: "file",
    id: "receipt-file",
    class: "gp-sr",
    accept: "application/json,.json,.jsonl,text/plain",
    tabindex: "-1",
    "aria-label": "Receipt file",
  });
  file.addEventListener("change", () => {
    const chosen = file.files?.[0];
    if (chosen) handlers.onFile(chosen);
  });
  const choose = button(doc, { label: "Choose file", variant: "secondary" }, () => file.click());
  const hasDraft = draft.trim().length > 0;
  const primary = hasDraft
    ? button(doc, { label: "Check this record", variant: "primary" }, handlers.onVerify)
    : button(doc, { label: "Check the sample record", variant: "primary" }, handlers.onSample);
  const alternate = hasDraft
    ? button(doc, { label: "Check the sample record instead", variant: "ghost" }, handlers.onSample)
    : null;
  const drop = el(doc, "div", { class: "gp-drop", id: "drop-zone" });
  drop.append(
    el(doc, "p", { class: "gp-eyebrow" }, "Receipt"),
    el(doc, "p", {}, "Paste a record below, or check the sample. Checking stays in this browser."),
    el(doc, "div", { class: "gp-row" }, choose, file),
    input,
    el(doc, "div", { class: "gp-row" }, primary, ...(alternate ? [alternate] : [])),
  );
  panel.append(drop, phaseBlock(doc, phase));
  return panel;
}

function phaseBlock(doc: Document, phase: VerifierPhase): HTMLElement {
  if (phase.name === "empty") return renderNotice(doc, "empty");
  if (phase.name === "loading") return renderNotice(doc, "loading");
  if (phase.name === "error") return renderNotice(doc, "error", phase.message);
  if (!phase.result || !phase.chain || !phase.when) return renderNotice(doc, "error", "The receipt could not be read.");
  return resultBlock(doc, phase.result, phase.chain, phase.when, phase.submitted ?? "");
}

function resultBlock(doc: Document, result: VerifyResult, chain: ChainState, when: string, submitted: string): HTMLElement {
  const rows = verdictRows(result);
  const passed = rows.filter((row) => row.passed).length;
  const worst = worstVerdict(rows.map((row) => row.verdict));
  const worstRow = rows.find((row) => row.verdict === worst) ?? rows[0];
  const tone = toneForStatus(worst === "valid" ? "valid" : worst);
  const allValid = rows.length > 0 && rows.every((row) => row.verdict === "valid");
  const list = el(doc, "div", { class: "gp-results" });
  const hero = el(doc, "section", { class: `gp-hero gp-hero-${tone}` });
  const title = el(doc, "h2", {}, worstRow?.label ?? "Result");
  title.prepend(icon(doc, tone === "valid" ? "check" : tone === "widened" ? "widen" : tone === "revoked" ? "ban" : "alert"));
  hero.append(
    el(doc, "div", {}, el(doc, "p", { class: "gp-eyebrow" }, allValid ? "Every record" : "Worst verdict"), title),
    badge(doc, toneForStatus(chain.state), chain.label),
  );
  list.append(
    hero,
    el(doc, "p", { class: "gp-hint gp-num" }, `${passed} passed, ${rows.length - passed} failed, ${rows.length} records. Checked at ${when}.`),
  );
  if (submitted.trim().length > 0) {
    list.append(codeView(doc, { id: "submitted-json", summary: "Show submitted text", code: submitted }));
  }
  for (const row of rows) {
    const record = result.records[row.index];
    const mark = row.passed ? "Pass" : "Fail";
    list.append(
      el(doc, "article", { class: "gp-card" },
        el(doc, "div", { class: "gp-card-top" },
          el(doc, "div", {},
            el(doc, "p", { class: "gp-eyebrow" }, formatLabel(row.format)),
            el(doc, "h3", {}, clipMiddle(row.id)),
            identity(doc, row.id, "Copy record id"),
          ),
          badge(doc, row.passed ? "valid" : toneForStatus(row.verdict), row.label),
        ),
        el(doc, "p", { class: row.passed ? "gp-passfail is-pass" : "gp-passfail is-fail" }, icon(doc, row.passed ? "check" : "x"), mark),
        el(doc, "p", { class: "gp-hint" }, row.summary),
        codeView(doc, {
          id: `result-${row.index}`,
          summary: "Show record JSON",
          code: JSON.stringify(record ?? row, null, 2),
        }),
      ),
    );
  }
  return list;
}

function identity(doc: Document, value: string, label: string): HTMLElement {
  return el(doc, "div", { class: "gp-identity" },
    el(doc, "span", { class: "gp-mono gp-clip", title: value }, clipMiddle(value)),
    copyButton(doc, value, label),
  );
}

function looksNumeric(value: string): boolean {
  return /^-?\d[\d,]*(?:\.\d+)?$/.test(value.trim());
}

function cssId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

export function recordDomId(id: string): string {
  return `record-${cssId(id)}`;
}
