import { el } from "../dom.js";

export function kbd(doc: Document, label: string): HTMLElement {
  return el(doc, "kbd", { class: "gp-kbd" }, label);
}

export function shortcutHint(platform: string): string {
  return /Mac|iPhone|iPad/i.test(platform) ? "⌘K" : "Ctrl K";
}

export function isPaletteShortcut(event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k";
}
