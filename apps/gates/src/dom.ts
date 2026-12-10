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
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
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
  path.setAttribute("d", PATHS[name] ?? PATHS["file"] ?? "");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.75");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

const PATHS: Record<string, string> = {
  check: "M5 12.5l4.2 4.2L19 7.5",
  x: "M7 7l10 10M17 7L7 17",
  clock: "M12 7.5V12l3 2M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z",
  ban: "M7 7l10 10M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z",
  alert: "M12 9v4.5M12 17h.01M12 4.5l8.2 14.5H3.8L12 4.5z",
  widen: "M4.5 12h15M14 7l5 5-5 5",
  hourglass: "M7 4.5h10M7 19.5h10M8.2 4.5c.4 4.2 7.6 5.2 7.6 7.5s-7.2 3.3-7.6 7.5M15.8 4.5c-.4 4.2-7.6 5.2-7.6 7.5s7.2 3.3 7.6 7.5",
  plus: "M12 6.5v11M6.5 12h11",
  copy: "M8.5 8.5h9v11h-9zM6.5 15.5h-1v-11h9v1",
  sun: "M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM12 3.5v1.8M12 18.7V20.5M4.8 4.8l1.3 1.3M17.9 17.9l1.3 1.3M3.5 12h1.8M18.7 12h1.8M4.8 19.2l1.3-1.3M17.9 6.1l1.3-1.3",
  moon: "M15.5 4.8A7.2 7.2 0 1 0 19.2 15 5.6 5.6 0 0 1 15.5 4.8z",
  file: "M7 3.5h6.2L18.5 8.8V20.5h-11.5zM13 3.8V9h5.2",
  link: "M9.2 14.8l-1.4 1.4a3.2 3.2 0 0 1-4.5-4.5l2.2-2.2a3.2 3.2 0 0 1 4.5 0M14.8 9.2l1.4-1.4a3.2 3.2 0 0 1 4.5 4.5l-2.2 2.2a3.2 3.2 0 0 1-4.5 0",
  break: "M8.2 15.2l-1.2 1.2a2.8 2.8 0 0 1-4-4L5.2 10M15.8 8.8l1.2-1.2a2.8 2.8 0 0 1 4 4L18.8 14M9 9l1 1M14 14l1 1",
};

export function statusIcon(status: string): SVGElement {
  if (status === "approved" || status === "intact") return icon("check");
  if (status === "denied" || status === "broken" || status === "tampered") return icon("x");
  if (status === "pending" || status === "loading") return icon("clock");
  if (status === "expired") return icon("hourglass");
  if (status === "revoked") return icon("ban");
  if (status === "widened") return icon("widen");
  if (status === "empty") return icon("file");
  return icon("alert");
}

export function clipMiddle(value: string): string {
  const compact = value.replace(/\s+/g, " ").trim();
  if (compact.length <= 22) return compact;
  return `${compact.slice(0, 8)}…${compact.slice(-4)}`;
}
