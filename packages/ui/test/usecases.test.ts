import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Window } from "happy-dom";
import { policyErrors, useCaseById, useCaseSection, useCases } from "../src/templates/usecases.js";

describe("use case presets", () => {
  it("matches the call policy rules", () => {
    assert.deepEqual(policyErrors(), []);
    assert.deepEqual(useCases.map((item) => item.id), ["payments", "treasury", "destructive", "exports", "code"]);
  });

  it("shows three steps, a held approval, and the auditor line", () => {
    const win = new Window();
    const document = win.document as unknown as Document;
    const node = useCaseSection(document, useCaseById("payments"), () => undefined);
    assert.equal(node.querySelectorAll(".gp-setup li").length, 3);
    assert.match(node.textContent ?? "", /Waiting for your approval/);
    assert.match(node.textContent ?? "", /What the evidence report shows/);
    assert.match(node.textContent ?? "", /payments-refunds/);
    assert.equal(node.querySelector("button")?.textContent?.includes("Check the sample record"), true);
    const destructive = useCaseById("destructive").policy;
    assert.equal((destructive as { destructiveHold: boolean }).destructiveHold, true);
  });
});
