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
          "Synthetic demo",
          "Sample Decision Records use a public demo key. The desk in the sample is not a customer. Nothing on this site sends a wire or changes a production tool.",
        ),
        fact(
          "The check",
          "Verify reports Valid, Tampered, Revoked, or Rejected. Rejected means the requester and the approver are the same party. Not a certification.",
        ),
        fact(
          "Presence",
          "A high-risk approval can ask for a local presence check in the browser. That check is not a passkey product. The recording on the home page uses a checkbox.",
        ),
        fact(
          "The access list",
          "The form keeps an address when this host is configured to. No count is published. If the host is in demo mode, the page says the address is not kept.",
        ),
        fact(
          "Mars",
          "Mars consumes a Decision Record in the demo. It does not issue one. A heal runs in the demo only when the record is Valid. The Mars product is not linked from this site.",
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
