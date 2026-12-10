import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Window } from "happy-dom";
import { badge } from "../src/components/badge.js";
import { button } from "../src/components/button.js";
import { codeView } from "../src/components/code-view.js";
import { field } from "../src/components/field.js";
import { isPaletteShortcut, kbd } from "../src/components/kbd.js";
import { meter } from "../src/components/meter.js";
import { emptyState, errorState, loadingState } from "../src/components/states.js";
import { steps } from "../src/components/steps.js";
import { verdictStrip } from "../src/components/strip.js";
import { dataTable } from "../src/components/table.js";
import { pushToast } from "../src/components/toast.js";

function doc(): Document {
  return new Window().document as unknown as Document;
}

describe("components", () => {
  it("names buttons, including the shortcut", () => {
    const document = doc();
    const node = button(document, { label: "Approve", variant: "primary", shortcut: "A", keyshortcuts: "A" });
    assert.equal(node.tagName, "BUTTON");
    assert.match(node.textContent ?? "", /Approve/);
    assert.equal(node.getAttribute("aria-keyshortcuts"), "A");
    assert.equal(node.querySelector("kbd")?.getAttribute("aria-hidden"), "true");
    assert.equal(node.querySelector("kbd")?.textContent, "A");
  });

  it("associates a label with an input and exposes an error", () => {
    const document = doc();
    const node = field(document, { id: "payee", label: "Payee", hint: "Legal name", invalid: true });
    const input = node.querySelector("input");
    assert.equal(node.querySelector("label")?.getAttribute("for"), "payee");
    assert.equal(input?.id, "payee");
    assert.equal(input?.getAttribute("aria-invalid"), "true");
    assert.match(node.textContent ?? "", /Legal name/);
  });

  it("puts the verdict word and an icon in the chip", () => {
    const document = doc();
    const node = badge(document, "widened", "Widened beyond mandate");
    assert.equal(node.classList.contains("gp-badge-widened"), true);
    assert.match(node.textContent ?? "", /Widened beyond mandate/);
    assert.equal(node.querySelector("svg")?.getAttribute("aria-hidden"), "true");
  });

  it("renders a table with a caption and column headers", () => {
    const document = doc();
    const node = dataTable(document, {
      caption: "Arguments",
      columns: ["Argument", "Value"],
      rows: [["amount", "10.00"]],
      rowHeader: true,
      numeric: [1],
    });
    assert.equal(node.querySelector("caption")?.textContent, "Arguments");
    assert.equal(node.querySelectorAll("th").length, 3);
    assert.equal(node.getAttribute("aria-label"), "Arguments");
  });

  it("hides raw JSON until the disclosure is opened", () => {
    const document = doc();
    const node = codeView(document, { id: "raw", summary: "Show record JSON", code: "{\"ok\":true}" });
    assert.equal(node.open, false);
    assert.equal(node.querySelector("summary")?.textContent, "Show record JSON");
    assert.match(node.querySelector("code")?.textContent ?? "", /\{"ok":true\}/);
    const copy = node.querySelector("button");
    assert.equal(copy?.getAttribute("data-copy")?.includes("ok"), true);
  });

  it("exposes empty, error, and loading states to assistive tech", () => {
    const document = doc();
    const empty = emptyState(document, { title: "Nothing checked yet", body: "Drop a receipt." });
    const error = errorState(document, { title: "Could not verify", body: "The receipt is empty." });
    const loading = loadingState(document, { title: "Checking", body: "Running the same checks." });
    assert.equal(empty.getAttribute("role"), "status");
    assert.equal(error.getAttribute("role"), "alert");
    assert.equal(loading.getAttribute("aria-busy"), "true");
    assert.match(loading.textContent ?? "", /Checking/);
  });

  it("announces a toast without shifting the page flow", () => {
    const document = doc();
    pushToast(document, "Copied");
    const host = document.getElementById("toasts");
    assert.equal(host?.getAttribute("aria-live"), "polite");
    assert.equal(host?.textContent, "Copied");
    assert.match(host?.className ?? "", /gp-toast-host/);
  });

  it("describes the budget meter in text", () => {
    const document = doc();
    const node = meter(document, {
      label: "Budget remaining",
      summary: "GBP 1,750.00 remaining of GBP 5,000.00",
      now: 1750,
      max: 5000,
      over: true,
    });
    const bar = node.querySelector("[role='meter']");
    assert.equal(bar?.getAttribute("aria-valuenow"), "1750");
    assert.equal(bar?.getAttribute("aria-valuetext"), "GBP 1,750.00 remaining of GBP 5,000.00");
    assert.match(node.textContent ?? "", /1,750.00 remaining/);
  });

  it("lists approval progress with a done step and a waiting step", () => {
    const document = doc();
    const node = steps(document, [
      { title: "A. Shah", detail: "Recorded", state: "done" },
      { title: "Second approval", detail: "Waiting", state: "waiting" },
    ], "1 of 2 approvals");
    assert.equal(node.querySelectorAll("li").length, 2);
    assert.match(node.textContent ?? "", /A\. Shah/);
    assert.match(node.textContent ?? "", /Waiting/);
  });

  it("keeps verdict counts in severity order", () => {
    const document = doc();
    const node = verdictStrip(document, { tampered: 1, widened: 2, revoked: 0, valid: 4 });
    const labels = Array.from(node.querySelectorAll(".gp-strip-label")).map((item) => item.textContent);
    assert.deepEqual(labels, ["Tampered", "Widened beyond mandate", "Revoked", "Valid"]);
    assert.equal(node.querySelector(".is-revoked"), null);
    assert.equal(node.querySelector(".is-tampered .gp-strip-count")?.textContent, "1");
  });

  it("recognises the command shortcut", () => {
    assert.equal(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false, altKey: false }), true);
    assert.equal(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: true, altKey: false }), true);
    assert.equal(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false, altKey: true }), false);
    assert.equal(kbd(doc(), "Ctrl K").textContent, "Ctrl K");
  });
});
