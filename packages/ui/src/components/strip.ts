import { el } from "../dom.js";

export interface StripCounts {
  tampered: number;
  widened: number;
  revoked: number;
  valid: number;
}

const ITEMS = [
  { key: "tampered", label: "Tampered" },
  { key: "widened", label: "Widened beyond mandate" },
  { key: "revoked", label: "Revoked" },
  { key: "valid", label: "Valid" },
] as const;

export function verdictStrip(doc: Document, counts: StripCounts): HTMLElement {
  const strip = el(doc, "div", { class: "gp-strip" });
  strip.setAttribute("role", "group");
  strip.setAttribute("aria-label", "Verdict counts, highest severity first");
  for (const item of ITEMS) {
    const count = counts[item.key];
    const cell = el(doc, "div", { class: count > 0 ? `gp-strip-item is-${item.key}` : "gp-strip-item" });
    cell.append(
      el(doc, "p", { class: "gp-strip-count gp-num" }, String(count)),
      el(doc, "p", { class: "gp-strip-label" }, item.label),
    );
    strip.append(cell);
  }
  return strip;
}
