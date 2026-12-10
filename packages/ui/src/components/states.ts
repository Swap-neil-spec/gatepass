import { el } from "../dom.js";
import { icon, iconForTone } from "../icons.js";

export interface StateSpec {
  title: string;
  body: string;
}

export function emptyState(doc: Document, spec: StateSpec): HTMLElement {
  return state(doc, "empty", "status", spec, "file");
}

export function errorState(doc: Document, spec: StateSpec): HTMLElement {
  return state(doc, "error", "alert", spec, "alert");
}

export function loadingState(doc: Document, spec: StateSpec): HTMLElement {
  const node = state(doc, "loading", "status", spec, "clock");
  node.setAttribute("aria-busy", "true");
  const mark = el(doc, "span", { class: "gp-spinner", "aria-hidden": "true" });
  node.querySelector("h2")?.prepend(mark);
  return node;
}

function state(doc: Document, name: string, role: string, spec: StateSpec, glyph: string): HTMLElement {
  const title = el(doc, "h2", {}, spec.title);
  title.prepend(icon(doc, glyph || iconForTone(name)));
  const node = el(doc, "div", { class: `gp-state gp-state-${name}`, role }, title, el(doc, "p", {}, spec.body));
  if (name !== "loading") node.setAttribute("aria-busy", "false");
  return node;
}
