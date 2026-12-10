import { el } from "@gatepass/ui";

export function renderTabs(
  doc: Document,
  tabs: readonly { id: string; label: string }[],
  current: string,
  onSelect: (id: string) => void,
): HTMLElement {
  const list = el(doc, "div", { class: "gp-tabs", role: "tablist", "aria-label": "Gate views" });
  for (const tab of tabs) {
    const selected = current === tab.id;
    const node = el(doc, "button", {
      type: "button",
      class: "gp-tab",
      role: "tab",
      id: `tab-${tab.id}`,
      "aria-controls": `panel-${tab.id}`,
      "aria-selected": selected ? "true" : "false",
      tabindex: selected ? "0" : "-1",
    }, tab.label);
    node.addEventListener("click", () => onSelect(tab.id));
    list.append(node);
  }
  return list;
}
