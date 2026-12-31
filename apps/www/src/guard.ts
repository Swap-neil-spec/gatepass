import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";
import { siteFooter, siteHeader } from "./chrome.js";
import { h } from "./dom.js";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("missing app root");

app.append(
  siteHeader("guard"),
  h("main", "", [
    h("div", "wrap section", [
      h("p", "kicker", ["Guard"]),
      h("h1", "display", ["The tool waits for a Valid record."]),
      h("p", "lede", [
        "Guard refuses a tool call when the Decision Record is missing, Tampered, or Revoked. A Valid record binds the exact arguments. No wire is sent from this page.",
      ]),
      h("div", "cta-row", [
        h("a", "btn btn-primary", ["See a Valid record"], { href: GOLDEN_VERIFY_URL }),
        h("a", "btn btn-secondary", ["Request access"], { href: "https://signup.usegatepass.com" }),
      ]),
    ]),
  ], { id: "content" }),
  siteFooter(),
);
