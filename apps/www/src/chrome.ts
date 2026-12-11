import "../../../packages/ui/src/tokens.css";
import "../../../packages/ui/src/brand.css";
import "../../../packages/ui/src/components.css";
import "./site.css";
import { sealMark } from "../../../packages/ui/src/mark.js";
import { initTheme, themeToggle } from "../../../packages/ui/src/theme.js";
import { h } from "./dom.js";

initTheme();

export function siteHeader(current: "home" | "verify" | "mars" | "trust" | "signup" | "approve"): HTMLElement {
  const links: Array<[string, string, typeof current]> = [
    ["/approve/", "Approve", "approve"],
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
  const access = h("a", "text-link header-access", ["Request access"], { href: "https://signup.usegatepass.com" });
  if (current === "signup") access.setAttribute("aria-current", "page");
  const skip = h("a", "skip-link", ["Skip to content"], { href: "#content" });
  return h("header", "topbar site-header", [
    skip,
    h("a", "brand", [h("span", "mark", [sealMark()]), h("span", "brand-name", ["GatePass"])], { href: "/" }),
    menu,
    nav,
    h("div", "header-actions", [themeToggle(), access]),
  ]);
}

export function siteFooter(): HTMLElement {
  return h("footer", "site-foot", [
    h("p", "", ["usegatepass.com"]),
    h("p", "", [
      "This site uses example findings and example Decision Records. Mars consumes GatePass records; it does not issue them. No production systems are changed in the example.",
    ]),
    h("p", "", [
      "Not a certification. No user count and no waitlist count. Example signing keys are public fixtures. Presence on the desk is a local browser check, not a passkey product.",
    ]),
    h("p", "foot-links", [
      h("a", "", ["Approve"], { href: "/approve/" }),
      h("a", "", ["Verify"], { href: "https://verify.usegatepass.com" }),
      h("a", "", ["Mars"], { href: "/mars/" }),
      h("a", "", ["Trust"], { href: "/trust/" }),
      h("a", "", ["Spec v0.1, experimental"], { href: "/SPEC.md" }),
      h("a", "", ["Early access"], { href: "/early-access/" }),
      h("a", "", ["Request access"], { href: "https://signup.usegatepass.com" }),
    ]),
  ]);
}
