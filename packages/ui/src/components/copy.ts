import { el } from "../dom.js";
import { pushToast } from "./toast.js";

export async function writeText(text: string, nav: Navigator | undefined = globalThis.navigator): Promise<boolean> {
  try {
    if (!nav?.clipboard?.writeText) return false;
    await nav.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function copyButton(doc: Document, value: string, label: string): HTMLButtonElement {
  const node = el(doc, "button", {
    class: "gp-btn gp-btn-ghost gp-copy",
    type: "button",
    "data-copy": value,
    "data-copy-label": label,
  }, label);
  node.addEventListener("click", () => {
    void writeText(value).then((ok) => {
      node.textContent = ok ? "Copied" : "Copy failed";
      pushToast(doc, ok ? "Copied" : "Copy failed");
      const view = doc.defaultView;
      view?.setTimeout(() => {
        node.textContent = label;
      }, 1400);
    });
  });
  return node;
}
