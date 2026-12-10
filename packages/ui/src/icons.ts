import { el } from "./dom.js";

const PATHS: Record<string, string> = {
  check: "M5 12.5l4.2 4.2L19 7.5",
  x: "M7 7l10 10M17 7L7 17",
  clock: "M12 7.5V12l3 2M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z",
  ban: "M7 7l10 10M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z",
  alert: "M12 9v4.5M12 17h.01M12 4.5l8.2 14.5H3.8L12 4.5z",
  widen: "M4.5 12h15M14 7l5 5-5 5",
  hourglass: "M7 4.5h10M7 19.5h10M8.2 4.5c.4 4.2 7.6 5.2 7.6 7.5s-7.2 3.3-7.6 7.5",
  plus: "M12 6.5v11M6.5 12h11",
  file: "M7 3.5h6.2L18.5 8.8V20.5h-11.5zM13 3.8V9h5.2",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16.2 16.2L20 20",
};

export type IconName = keyof typeof PATHS;

export function icon(doc: Document, name: string): SVGElement {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "gp-icon");
  const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name] ?? PATHS["alert"] ?? "");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.75");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

export function iconForTone(tone: string): string {
  if (tone === "valid") return "check";
  if (tone === "widened") return "widen";
  if (tone === "revoked") return "ban";
  if (tone === "tampered") return "alert";
  if (tone === "denied") return "x";
  if (tone === "held" || tone === "pending") return "clock";
  if (tone === "expired") return "hourglass";
  if (tone === "empty") return "file";
  return "alert";
}

export function text(doc: Document, value: string): Text {
  return doc.createTextNode(value);
}

export { el };
