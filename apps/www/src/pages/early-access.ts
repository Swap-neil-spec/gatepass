import { DESIGN_PARTNER_PLACEHOLDER_URL } from "../../../signup/src/partners.js";
import { EARLY_ACCESS } from "../../../signup/src/pricing.js";
import { siteFooter, siteHeader } from "../chrome.js";
import { signupOrigin } from "../hosts.js";
import { h } from "../dom.js";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

app.append(
  siteHeader("home"),
  h("main", "", [
    h("div", "wrap section", [
      h("p", "kicker", [EARLY_ACCESS.kicker]),
      h("h1", "display", [EARLY_ACCESS.title]),
      h("p", "plain", [EARLY_ACCESS.lede]),
      h("div", "grid-3", EARLY_ACCESS.tiers.map((tier) => priceCard(tier.name, tier.price, tier.detail))),
      h("p", "plain", [EARLY_ACCESS.partner]),
      h("p", "plain", [EARLY_ACCESS.recordkeeping]),
      h("div", "cta-row", [
        h("a", "btn btn-primary", ["Request access"], { href: signupOrigin() }),
        h("a", "btn btn-secondary", ["Book a design partner slot"], {
          href: DESIGN_PARTNER_PLACEHOLDER_URL,
          rel: "nofollow noopener noreferrer",
        }),
      ]),
      h("p", "note", [EARLY_ACCESS.placeholder]),
    ]),
  ], { id: "content" }),
  siteFooter(),
);

function priceCard(name: string, price: string, detail: string): HTMLElement {
  return h("article", "card price", [
    h("p", "kicker", ["Hypothesis"]),
    h("strong", "", [name]),
    h("p", "figure", [price]),
    h("p", "", [detail]),
  ]);
}
