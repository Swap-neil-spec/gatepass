import { el } from "../dom.js";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export interface ButtonSpec {
  label: string;
  variant?: ButtonVariant;
  shortcut?: string;
  keyshortcuts?: string;
  pressed?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
  name?: string;
  value?: string;
  id?: string;
}

export function button(doc: Document, spec: ButtonSpec, onClick?: () => void): HTMLButtonElement {
  const variant = spec.variant ?? "secondary";
  const attrs: Record<string, string> = {
    class: `gp-btn gp-btn-${variant}`,
    type: spec.type ?? "button",
  };
  if (spec.id) attrs["id"] = spec.id;
  if (spec.name) attrs["name"] = spec.name;
  if (spec.value) attrs["value"] = spec.value;
  if (spec.pressed !== undefined) attrs["aria-pressed"] = spec.pressed ? "true" : "false";
  if (spec.keyshortcuts) attrs["aria-keyshortcuts"] = spec.keyshortcuts;
  const node = el(doc, "button", attrs, el(doc, "span", {}, spec.label));
  if (spec.disabled) node.disabled = true;
  if (spec.shortcut) {
    node.append(el(doc, "kbd", { class: "gp-kbd", "aria-hidden": "true" }, spec.shortcut));
  }
  if (onClick) node.addEventListener("click", onClick);
  return node;
}
