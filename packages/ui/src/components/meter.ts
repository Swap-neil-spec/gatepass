import { el } from "../dom.js";

export interface MeterSpec {
  label: string;
  summary: string;
  now: number;
  max: number;
  over: boolean;
}

export function meter(doc: Document, spec: MeterSpec): HTMLElement {
  const ratio = spec.max <= 0 ? 0 : Math.min(1, Math.max(0, spec.now / spec.max));
  const fill = el(doc, "span");
  fill.style.width = `${Math.round(ratio * 100)}%`;
  const bar = el(
    doc,
    "div",
    {
      class: spec.over ? "gp-meter is-over" : "gp-meter",
      role: "meter",
      "aria-label": spec.label,
      "aria-valuemin": "0",
      "aria-valuemax": String(spec.max),
      "aria-valuenow": String(spec.now),
      "aria-valuetext": spec.summary,
    },
    fill,
  );
  return el(
    doc,
    "div",
    { class: "gp-meter-block" },
    el(doc, "p", { class: "gp-eyebrow" }, spec.label),
    bar,
    el(doc, "p", { class: "gp-num gp-meter-summary" }, spec.summary),
  );
}
