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
          "Sample Decision Records use a public demo key. Demo BD is not a customer. Nothing on this site sends a wire or changes a production tool.",
        ),
        fact(
          "The check",
          "Verify reports Valid, Tampered, Revoked, or Rejected. Rejected means the requester and the approver are the same party. Not a certification.",
        ),
        fact(
          "Presence",
          "webauthn_local is a localhost presence check for the desk. It is not a passkey product. passkey_stub is the checkbox path, and only when that path is asked for. The recording on the home page uses the checkbox.",
        ),
        fact(
          "The access list",
          "Until a database is connected, the public form runs in demo mode. An address is not kept after the server restarts. No count is published.",
        ),
        fact(
          "Mars",
          "Mars consumes a Decision Record in the demo. It does not issue one. GatePass did not sign the Mars brief hash. The Mars host is not linked until that name is actually serving.",
        ),
        fact(
          "A phrase list, if you go looking",
          "A synthetic phrase-list check lives in the repo. It is not an intent model and not a certification.",
        ),
      ]),
      h("p", "note", [
        "No public disclosure address is published yet. Use the access form and say security if you need a reply.",
      ]),
    ]),
  ]),
  siteFooter(),
);

function fact(title: string, body: string): HTMLElement {
  return h("article", "card", [h("h3", "", [title]), h("p", "", [body])]);
}
