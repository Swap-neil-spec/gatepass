const NS = "http://www.w3.org/2000/svg";

export function sealMark(): SVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML =
    '<circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" stroke-width="1.5"></circle><path d="M11 16.4 14.1 19.4 21.2 12.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>';
  return svg;
}
