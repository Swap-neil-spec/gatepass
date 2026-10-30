import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./site.css";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { initTheme } from "../../../packages/ui/src/theme.js";
import { h } from "./dom.js";

initTheme();

export function siteHeader(
  current: "home" | "verify" | "mars" | "trust" | "signup",
  options: { overlay?: boolean } = {},
): HTMLElement {
  const links: Array<[string, string, typeof current]> = [
    ["https://verify.usegatepass.com", "Verify", "verify"],
    ["/mars/", "Mars", "mars"],
    ["/trust/", "Trust", "trust"],
  ];
  const nav = h("nav", "site-nav", [], { "aria-label": "Primary", id: "site-nav" });
  for (const [href, label, id] of links) {
    const anchor = h("a", id === "mars" ? "mars-link" : "", [label], { href });
    if (id === current) anchor.setAttribute("aria-current", "page");
    nav.append(anchor);
  }
  const menu = document.createElement("button");
  menu.type = "button";
  menu.className = "btn btn-ghost btn-sm nav-toggle";
  menu.textContent = "Menu";
  menu.setAttribute("aria-expanded", "false");
  menu.setAttribute("aria-controls", "site-nav");
  menu.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    menu.setAttribute("aria-expanded", String(open));
    menu.textContent = open ? "Close" : "Menu";
  });
  const skip = h("a", "skip-link", ["Skip to content"], { href: "#content" });
  const brand = h("a", "brand", [h("span", "mark", [sealMark()]), h("span", "brand-name", ["GatePass"])], { href: "/" });
  const parts: Array<Node> = [skip, brand, menu, nav];
  if (!options.overlay) {
    const access = h("a", "btn btn-primary", ["Request access"], { href: "https://signup.usegatepass.com" });
    if (current === "signup") access.setAttribute("aria-current", "page");
    parts.push(h("div", "header-actions", [access]));
  }
  return h("header", options.overlay ? "topbar site-header is-overlay" : "topbar site-header", parts);
}

export function siteFooter(): HTMLElement {
  return h("footer", "site-foot", [
    h("div", "wrap foot-grid", [
      h("div", "", [
        h("p", "foot-brand", ["GatePass"]),
        h("p", "foot-tag", ["A verifiable receipt for agent actions."]),
      ]),
      h("div", "", [
        h("p", "foot-label", ["Product"]),
        h("div", "foot-links", [
          h("a", "", ["Verify"], { href: "https://verify.usegatepass.com" }),
          h("a", "", ["Mars"], { href: "/mars/" }),
          h("a", "", ["Request access"], { href: "https://signup.usegatepass.com" }),
        ]),
      ]),
      h("div", "", [
        h("p", "foot-label", ["Record"]),
        h("div", "foot-links", [
          h("a", "", ["Trust"], { href: "/trust/" }),
          h("a", "", ["Spec v0.1, experimental"], { href: "/SPEC.md" }),
        ]),
      ]),
    ]),
    h("div", "wrap foot-notes", [
      h("p", "", [
        "Demo uses synthetic findings and sample Decision Records. Mars consumes GatePass records; it does not issue them. No production systems are changed in the demo.",
      ]),
      h("p", "", [
        "Not a certification. No user count and no waitlist count. Demo signing keys are public fixtures. Presence on the desk is a local browser check, not a passkey product.",
      ]),
    ]),
  ]);
}
