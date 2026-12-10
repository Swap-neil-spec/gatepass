import { el } from "../dom.js";

export function card(doc: Document, ...children: Array<Node | string>): HTMLElement {
  return el(doc, "article", { class: "gp-card" }, ...children);
}
