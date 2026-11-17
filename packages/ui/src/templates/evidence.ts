import { badge } from "../components/badge.js";
import { codeView } from "../components/code-view.js";
import { copyButton } from "../components/copy.js";
import { verdictStrip, type StripCounts } from "../components/strip.js";
import { el } from "../dom.js";
import type { Tone } from "../components/badge.js";

export interface EvidenceRecord {
  id: string;
  title: string;
  verdict: Tone;
  verdictLabel: string;
  format: string;
  actor: string;
  tool: string;
  amount: string;
  hash: string;
  checkedAt: string;
  summary: string;
}

export interface EvidenceModel {
  intro: string;
  generatedAt: string;
  sampleNote: string;
  footer: string;
  records: EvidenceRecord[];
}

export function evidenceCounts(records: readonly EvidenceRecord[]): StripCounts {
  const counts: StripCounts = { tampered: 0, widened: 0, revoked: 0, valid: 0 };
  for (const record of records) {
    if (record.verdict === "tampered" || record.verdict === "widened" || record.verdict === "revoked" || record.verdict === "valid") {
      counts[record.verdict] += 1;
    }
  }
  return counts;
}

export function evidenceMain(doc: Document, model: EvidenceModel): HTMLElement {
  const root = el(doc, "div", { class: "gp-stack" });
  root.append(
    el(doc, "p", { class: "gp-sample" }, el(doc, "span", { class: "gp-sample-mark" }, "Synthetic sample"), model.sampleNote),
    el(doc, "p", { class: "gp-eyebrow" }, `Generated ${model.generatedAt}`),
    el(doc, "h1", {}, "Evidence report"),
    el(doc, "p", { class: "gp-lede" }, model.intro),
    verdictStrip(doc, evidenceCounts(model.records)),
  );

  const nav = el(doc, "nav", { class: "gp-record-nav", "aria-label": "Records in this report" });
  for (const record of model.records) {
    nav.append(el(doc, "a", { href: `#${record.id}` }, `${record.verdictLabel}: ${record.title}`));
  }
  root.append(nav);

  for (const record of model.records) {
    const json = JSON.stringify(
      {
        id: record.id,
        title: record.title,
        verdict: record.verdict,
        format: record.format,
        actor: record.actor,
        tool: record.tool,
        amount: record.amount,
        hash: record.hash,
        checkedAt: record.checkedAt,
        summary: record.summary,
        sample: true,
      },
      null,
      2,
    );
    const facts = el(doc, "dl", { class: "gp-facts" });
    facts.append(
      fact(doc, "Actor", record.actor, false),
      fact(doc, "Tool", record.tool, false),
      fact(doc, "Amount", record.amount, false),
      fact(doc, "Checked", record.checkedAt, false),
      fact(doc, "Hash", record.hash, true),
    );
    root.append(
      el(
        doc,
        "article",
        { class: "gp-card", id: record.id },
        el(
          doc,
          "div",
          { class: "gp-card-top" },
          el(doc, "div", {}, el(doc, "p", { class: "gp-eyebrow" }, record.format), el(doc, "h2", {}, record.title)),
          badge(doc, record.verdict, record.verdictLabel),
        ),
        facts,
        el(doc, "p", { class: "gp-hint" }, record.summary),
        codeView(doc, { id: `${record.id}-json`, summary: "Show record JSON", code: json }),
      ),
    );
  }
  return root;
}

function fact(doc: Document, label: string, value: string, withCopy: boolean): HTMLElement {
  const valueNode = el(doc, "dd", { class: "gp-mono gp-hash" }, value);
  if (withCopy) valueNode.append(copyButton(doc, value, `Copy ${label.toLowerCase()}`));
  return el(doc, "div", { class: "gp-fact" }, el(doc, "dt", {}, label), valueNode);
}
