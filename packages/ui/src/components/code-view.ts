import { el } from "../dom.js";
import { copyButton } from "./copy.js";

export function codeView(
  doc: Document,
  spec: { id: string; summary: string; code: string; open?: boolean },
): HTMLDetailsElement {
  const pre = el(doc, "pre", { class: "gp-code-pre", id: `${spec.id}-code`, tabindex: "0" });
  pre.append(el(doc, "code", {}, spec.code));
  const details = el(
    doc,
    "details",
    { class: "gp-code", id: spec.id },
    el(doc, "summary", {}, spec.summary),
    el(
      doc,
      "div",
      { class: "gp-code-bar" },
      el(doc, "span", { class: "gp-eyebrow" }, "JSON"),
      copyButton(doc, spec.code, "Copy JSON"),
    ),
    pre,
  );
  if (spec.open) details.open = true;
  return details;
}
