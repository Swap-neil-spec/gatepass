export function choiceGroup(input: {
  label: string;
  idPrefix: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string | null;
  invalid?: boolean;
  onChange: (value: string) => void;
}): HTMLElement {
  const group = document.createElement("div");
  group.className = "roles";
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", input.label);
  if (input.invalid) group.setAttribute("aria-invalid", "true");
  const legend = document.createElement("p");
  legend.className = "field-label";
  legend.textContent = input.label;
  const row = document.createElement("div");
  row.className = "role-row";
  const selected = input.options.findIndex(([id]) => id === input.value);
  input.options.forEach(([id, label], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.id = `${input.idPrefix}-${id}`;
    button.textContent = label;
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", String(id === input.value));
    button.tabIndex = (selected < 0 ? index === 0 : id === input.value) ? 0 : -1;
    button.addEventListener("click", () => input.onChange(id));
    button.addEventListener("keydown", (event) => {
      const next = moveChoice(input.options.length, selected < 0 ? 0 : selected, event.key);
      if (next === null) return;
      event.preventDefault();
      const picked = input.options[next]?.[0];
      if (picked) input.onChange(picked);
    });
    row.append(button);
  });
  group.append(legend, row);
  return group;
}

function moveChoice(length: number, index: number, key: string): number | null {
  if (length === 0) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return (index + 1) % length;
  if (key === "ArrowLeft" || key === "ArrowUp") return (index - 1 + length) % length;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return null;
}
