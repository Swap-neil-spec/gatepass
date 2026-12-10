import { el } from "../dom.js";

export interface FieldSpec {
  id: string;
  label: string;
  hint?: string;
  value?: string;
  multiline?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

export function field(doc: Document, spec: FieldSpec): HTMLDivElement {
  const control = spec.multiline
    ? el(doc, "textarea", {
        class: "gp-textarea",
        id: spec.id,
        spellcheck: "false",
        autocomplete: "off",
      })
    : el(doc, "input", {
        class: "gp-input",
        id: spec.id,
        type: "text",
        spellcheck: "false",
        autocomplete: "off",
      });
  if (spec.value) control.value = spec.value;
  const hintId = `${spec.id}-hint`;
  if (spec.invalid) control.setAttribute("aria-invalid", "true");
  const described = [spec.hint ? hintId : "", spec.describedBy ?? ""].filter(Boolean).join(" ");
  if (described) control.setAttribute("aria-describedby", described);
  const wrap = el(doc, "div", { class: spec.invalid ? "gp-field is-invalid" : "gp-field" });
  wrap.append(el(doc, "label", { class: "gp-label", for: spec.id }, spec.label), control);
  if (spec.hint) wrap.append(el(doc, "p", { class: "gp-hint", id: hintId }, spec.hint));
  return wrap;
}
