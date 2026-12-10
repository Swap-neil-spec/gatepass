import { button, el, field } from "@gatepass/ui";

export function verifierForm(
  doc: Document,
  draft: string,
  handlers: {
    onDraft: (value: string) => void;
    onFile: (file: File) => void;
    onVerify: () => void;
    onSample: () => void;
  },
): HTMLElement {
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
  return drop;
}
