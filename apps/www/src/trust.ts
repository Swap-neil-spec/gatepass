import { siteFooter, siteHeader } from "./chrome.js";
import { h } from "./dom.js";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

app.append(
  siteHeader("trust"),
  h("main", "", [
    h("div", "wrap section", [
      h("p", "kicker", ["Trust"]),
      h("h1", "display", ["What this site is, and is not."]),
      h("div", "grid-2", [
        fact(
          "Public verification key",
          "Decision Records on this site use a public verification key. This desk is not a customer. No wire is sent, and no production tool is changed.",
        ),
        fact(
          "The check",
          "Verify reports Valid, Tampered, Revoked, or Rejected. Rejected means the requester and the approver are the same party. Not a certification.",
        ),
        fact(
          "Presence",
          "A high-risk approval can ask for a local presence check in the browser. That check is not a passkey product.",
        ),
        fact(
          "The access list",
          "The form keeps an address when this host is configured to. No count is published. If this host does not keep addresses, the page says so.",
        ),
        fact(
          "No logos yet",
          "There is no customer list on this site, and no metric that stands in for one.",
        ),
      ]),
      h("p", "note", ["No public disclosure address is published yet. Use the access form and say security if you need a reply."]),
    ]),
  ], { id: "content" }),
  siteFooter(),
);

function fact(title: string, body: string): HTMLElement {
  return h("article", "card", [h("h3", "", [title]), h("p", "", [body])]);
}
