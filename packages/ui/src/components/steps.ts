import { el } from "../dom.js";
import { icon } from "../icons.js";

export interface StepSpec {
  title: string;
  detail: string;
  state: "done" | "waiting";
}

export function steps(doc: Document, items: StepSpec[], label: string): HTMLElement {
  const list = el(doc, "ol", { class: "gp-steps" });
  for (const item of items) {
    const mark = el(doc, "span", { class: `gp-step-mark is-${item.state}`, "aria-hidden": "true" }, icon(doc, item.state === "done" ? "check" : "clock"));
    list.append(
      el(
        doc,
        "li",
        { class: `gp-step is-${item.state}` },
        mark,
        el(doc, "div", {}, el(doc, "p", { class: "gp-step-title" }, item.title), el(doc, "p", { class: "gp-hint" }, item.detail)),
      ),
    );
  }
  return el(doc, "div", { class: "gp-steps-block" }, el(doc, "p", { class: "gp-eyebrow" }, label), list);
}
