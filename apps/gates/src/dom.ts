export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    node.append(child instanceof Node ? child : document.createTextNode(child));
  }
  return node;
}

export function clear(node: HTMLElement): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function icon(name: string): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("icon");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name] ?? PATHS["dot"] ?? "");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "2");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

const PATHS: Record<string, string> = {
  check: "M5 12.5l4.2 4.2L19 7",
  x: "M7 7l10 10M17 7L7 17",
  clock: "M12 7v6l4 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  ban: "M6 6l12 12M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  alert: "M12 8v5M12 17h.01M12 3l9 16H3L12 3z",
  widen: "M5 12h14M13 6l6 6-6 6",
  hourglass: "M7 4h10M7 20h10M8 4c0 5 8 6 8 8s-8 3-8 8M16 4c0 5-8 6-8 8s8 3 8 8",
  dot: "M12 12h.01",
};

export function statusIcon(status: string): SVGElement {
  if (status === "approved" || status === "intact") return icon("check");
  if (status === "denied" || status === "broken") return icon("x");
  if (status === "pending" || status === "loading") return icon("clock");
  if (status === "expired") return icon("hourglass");
  if (status === "revoked") return icon("ban");
  if (status === "widened") return icon("widen");
  if (status === "malformed") return icon("alert");
  return icon("alert");
}
