import { el } from "@gatepass/ui";
import { filterCommands, nextOption, type PaletteCommand } from "./palette.js";

export interface PaletteController {
  close: () => void;
}

export function openPalette(
  doc: Document,
  commands: readonly PaletteCommand[],
  onRun: (command: PaletteCommand) => void,
): PaletteController {
  const backdrop = el(doc, "div", { class: "gp-backdrop" });
  const dialog = el(doc, "div", {
    class: "gp-palette",
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "palette-label",
  });
  const input = el(doc, "input", {
    class: "gp-input",
    id: "palette-input",
    type: "text",
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": "true",
    "aria-controls": "palette-list",
    "aria-label": "Find a command",
    autocomplete: "off",
    spellcheck: "false",
  });
  const listHost = el(doc, "div", { id: "palette-list-host" });
  dialog.append(el(doc, "h2", { id: "palette-label", class: "gp-sr" }, "Commands"), input, listHost);
  backdrop.append(dialog);
  const previous = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
  let query = "";
  let active = 0;
  let visible = filterCommands(commands, query);

  const paintList = () => {
    visible = filterCommands(commands, query);
    if (active >= visible.length) active = 0;
    listHost.replaceChildren(optionList(doc, visible, active, (command) => finish(command)));
    const current = visible[active];
    if (current) input.setAttribute("aria-activedescendant", `palette-option-${active}`);
    else input.removeAttribute("aria-activedescendant");
    const selected = listHost.querySelector<HTMLElement>('[aria-selected="true"]');
    selected?.scrollIntoView({ block: "nearest" });
  };

  const finish = (command: PaletteCommand | undefined) => {
    close();
    if (command) onRun(command);
  };

  const close = () => {
    backdrop.remove();
    doc.getElementById("main")?.removeAttribute("inert");
    doc.querySelector("header")?.removeAttribute("inert");
    previous?.focus();
    doc.removeEventListener("keydown", onKey, true);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    const next = nextOption(active, event.key, visible.length);
    if (next !== null) {
      event.preventDefault();
      active = next;
      paintList();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      finish(visible[active]);
      return;
    }
    if (event.key === "Tab") {
      const items = [input, ...listHost.querySelectorAll<HTMLElement>("[role='option']")];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && doc.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && doc.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  input.addEventListener("input", () => {
    query = input.value;
    active = 0;
    paintList();
  });
  backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) close();
  });
  doc.addEventListener("keydown", onKey, true);
  doc.getElementById("main")?.setAttribute("inert", "");
  doc.querySelector("header")?.setAttribute("inert", "");
  doc.body.append(backdrop);
  paintList();
  input.focus();
  return { close };
}

function optionList(
  doc: Document,
  commands: readonly PaletteCommand[],
  active: number,
  onRun: (command: PaletteCommand) => void,
): HTMLElement {
  if (commands.length === 0) return el(doc, "p", { class: "gp-hint gp-palette-empty", role: "status" }, "No matching commands");
  const list = el(doc, "div", { id: "palette-list", role: "listbox", tabindex: "0", "aria-label": "Matching commands" });
  let group = "";
  commands.forEach((command, index) => {
    if (command.group !== group) {
      group = command.group;
      list.append(el(doc, "div", { role: "presentation", class: "gp-option-group" }, group));
    }
    const option = el(doc, "div", {
      role: "option",
      id: `palette-option-${index}`,
      class: "gp-option",
      "aria-selected": index === active ? "true" : "false",
    }, el(doc, "span", {}, command.label), el(doc, "span", { class: "gp-option-hint" }, command.hint));
    option.addEventListener("mousedown", (event) => {
      event.preventDefault();
      onRun(command);
    });
    list.append(option);
  });
  return list;
}
