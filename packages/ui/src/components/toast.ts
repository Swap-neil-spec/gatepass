import { el } from "../dom.js";

export function ensureToaster(doc: Document): HTMLElement {
  const existing = doc.getElementById("toasts");
  if (existing) return existing;
  const host = el(doc, "div", { class: "gp-toast-host", id: "toasts", "aria-live": "polite" });
  doc.body.append(host);
  return host;
}

export function pushToast(doc: Document, message: string): void {
  const host = ensureToaster(doc);
  const item = el(doc, "div", { class: "gp-toast", role: "status" }, message);
  host.append(item);
  const reduce = doc.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches ?? false;
  doc.defaultView?.setTimeout(() => {
    item.remove();
  }, reduce ? 1600 : 2400);
}
