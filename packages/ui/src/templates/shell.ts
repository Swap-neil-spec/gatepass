import { decisionResult } from "./approval.js";
import { el } from "../dom.js";

export const THEME_KEY = "gates-theme";

export const THEME_BOOT = `(function () {
  try {
    var stored = localStorage.getItem("${THEME_KEY}");
    var theme = stored === "light" || stored === "dark"
      ? stored
      : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
  } catch (error) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();`;

const approved = decisionResult("approve");
const denied = decisionResult("deny");

export const PAGE_SCRIPT = `(function () {
  var key = "${THEME_KEY}";
  function paintTheme() {
    var dark = document.documentElement.getAttribute("data-theme") === "dark";
    var button = document.getElementById("theme-toggle");
    if (!button) return;
    button.textContent = dark ? "Light" : "Dark";
    button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    button.setAttribute("aria-pressed", dark ? "true" : "false");
  }
  paintTheme();
  var toggle = document.getElementById("theme-toggle");
  if (toggle) toggle.addEventListener("click", function () {
    var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try { localStorage.setItem(key, next); } catch (error) {}
    document.documentElement.setAttribute("data-theme", next);
    paintTheme();
  });
  function announce(text) {
    var live = document.getElementById("toasts");
    if (!live) return;
    var item = document.createElement("div");
    item.className = "gp-toast";
    item.setAttribute("role", "status");
    item.textContent = text;
    live.append(item);
    window.setTimeout(function () { item.remove(); }, 1600);
  }
  document.addEventListener("click", function (event) {
    var button = event.target && event.target.closest ? event.target.closest("[data-copy]") : null;
    if (!button) return;
    var value = button.getAttribute("data-copy") || "";
    var label = button.getAttribute("data-copy-label") || "Copy";
    var done = function (ok) {
      button.textContent = ok ? "Copied" : "Copy failed";
      announce(ok ? "Copied" : "Copy failed");
      window.setTimeout(function () { button.textContent = label; }, 1400);
    };
    if (!navigator.clipboard || !navigator.clipboard.writeText) { done(false); return; }
    navigator.clipboard.writeText(value).then(function () { done(true); }, function () { done(false); });
  });
  var form = document.getElementById("decision");
  if (!form) return;
  function decide(choice) {
    var actions = document.getElementById("decision-actions");
    var result = document.getElementById("decision-result");
    if (!actions || !result) return;
    var approved = choice === "approve";
    actions.setAttribute("hidden", "");
    result.removeAttribute("hidden");
    result.className = approved ? "gp-state gp-state-valid" : "gp-state gp-state-tampered";
    result.setAttribute("role", "status");
    result.textContent = "";
    var title = document.createElement("h2");
    title.tabIndex = -1;
    title.textContent = approved ? ${JSON.stringify(approved.title)} : ${JSON.stringify(denied.title)};
    var body = document.createElement("p");
    body.textContent = approved ? ${JSON.stringify(approved.body)} : ${JSON.stringify(denied.body)};
    result.append(title, body);
    title.focus();
  }
  form.addEventListener("click", function (event) {
    var button = event.target && event.target.closest ? event.target.closest("button") : null;
    if (!button || !form.contains(button)) return;
    event.preventDefault();
    decide(button.getAttribute("value") === "deny" ? "deny" : "approve");
  });
  document.addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    var tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    var name = (event.key || "").toLowerCase();
    if (name !== "a" && name !== "d") return;
    var actions = document.getElementById("decision-actions");
    if (!actions || actions.hasAttribute("hidden")) return;
    event.preventDefault();
    decide(name === "a" ? "approve" : "deny");
  });
})();`;

const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%2312161c'/%3E%3Cpath d='M5 3.5v9M11 3.5v9' stroke='%23f4f5f7' stroke-width='1.4'/%3E%3C/svg%3E";

export type PageId = "gates" | "approval" | "evidence";

export function renderDocument(
  doc: Document,
  css: string,
  spec: { title: string; description: string; current: PageId; footer: string; main: HTMLElement },
): void {
  const root = doc.documentElement;
  root.lang = "en";
  root.setAttribute("data-theme", "light");
  const head = doc.head ?? doc.createElement("head");
  if (!doc.head) root.append(head);
  head.append(
    el(doc, "meta", { charset: "utf-8" }),
    el(doc, "meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
    el(doc, "title", {}, spec.title),
    el(doc, "meta", { name: "description", content: spec.description }),
    el(doc, "link", { rel: "icon", href: ICON }),
  );
  const boot = el(doc, "script");
  boot.textContent = THEME_BOOT;
  const style = el(doc, "style");
  style.textContent = css;
  head.append(boot, style);

  const body = doc.body ?? doc.createElement("body");
  if (!doc.body) root.append(body);
  const main = el(doc, "main", { id: "main", class: "gp-wrap gp-page" }, spec.main);
  const script = el(doc, "script");
  script.textContent = PAGE_SCRIPT;
  body.append(
    el(doc, "a", { class: "gp-skip", href: "#main" }, "Skip to content"),
    header(doc, spec.current),
    main,
    el(doc, "footer", { class: "gp-footer" }, el(doc, "div", { class: "gp-wrap" }, el(doc, "p", {}, spec.footer))),
    el(doc, "div", { id: "toasts", class: "gp-toast-host", "aria-live": "polite" }),
    script,
  );
}

function header(doc: Document, current: PageId): HTMLElement {
  const link = (href: string, label: string, id: PageId) => {
    const node = el(doc, "a", { href }, label);
    if (id === current) node.setAttribute("aria-current", "page");
    return node;
  };
  const theme = el(doc, "button", { id: "theme-toggle", class: "gp-btn gp-btn-secondary", type: "button" }, "Dark");
  theme.setAttribute("aria-label", "Switch to dark theme");
  return el(
    doc,
    "header",
    { class: "gp-header" },
    el(
      doc,
      "div",
      { class: "gp-wrap gp-header-row" },
      el(doc, "a", { class: "gp-logo", href: "./index.html" }, el(doc, "span", { class: "gp-logo-mark", "aria-hidden": "true" }), "GatePass"),
      el(
        doc,
        "nav",
        { class: "gp-nav", "aria-label": "Pages" },
        link("./index.html", "Gates", "gates"),
        link("./approval.html", "Approval", "approval"),
        link("./evidence.html", "Evidence", "evidence"),
      ),
      el(doc, "div", { class: "gp-header-actions" }, theme),
    ),
  );
}
