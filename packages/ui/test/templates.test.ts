import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { Window } from "happy-dom";
import { approvalMain, bindDecision, decisionResult } from "../src/templates/approval.js";
import { evidenceCounts } from "../src/templates/evidence.js";
import { approvalDocument, approvalHtmlPath, evidenceDocument, evidenceHtmlPath, readTokensCss } from "../src/templates/pages.js";
import { PAGE_SCRIPT } from "../src/templates/shell.js";
import { sampleApproval, sampleEvidence } from "../src/templates/sample.js";

const css = readTokensCss();

function literalPattern(value: string): RegExp {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

describe("approval template", () => {
  it("shows the action before the explanation", () => {
    const html = approvalDocument(css);
    const amountAt = html.indexOf(sampleApproval.amount);
    const payeeAt = html.indexOf(sampleApproval.payee);
    const tableAt = html.indexOf("Requested arguments compared with policy");
    assert.equal(amountAt > 0 && amountAt < payeeAt && payeeAt < tableAt, true);
    assert.match(html, /Synthetic sample/);
    assert.match(html, /1 of 2 approvals/);
    assert.match(html, /Budget remaining/);
    assert.match(html, /Outside policy/);
    assert.match(html, new RegExp(sampleApproval.account));
    assert.match(html, /bank\.wire/);
    assert.match(html, />Approve</);
    assert.match(html, />Deny</);
  });

  it("records approve and deny from the buttons and the keyboard", () => {
    const win = new Window();
    const document = win.document as unknown as Document;
    document.body.append(approvalMain(document, sampleApproval));
    bindDecision(document);
    const approve = document.querySelector<HTMLButtonElement>('button[value="approve"]');
    assert.ok(approve);
    approve.click();
    assert.equal(document.querySelector("#decision-result h2")?.textContent, decisionResult("approve").title);
    const fresh = new Window();
    const second = fresh.document as unknown as Document;
    second.body.append(approvalMain(second, sampleApproval));
    bindDecision(second);
    second.dispatchEvent(new fresh.KeyboardEvent("keydown", { key: "d", bubbles: true }) as unknown as Event);
    assert.equal(second.querySelector("#decision-result h2")?.textContent, decisionResult("deny").title);
  });

  it("keeps the static script on the same decision copy", () => {
    assert.match(PAGE_SCRIPT, new RegExp(decisionResult("approve").title));
    assert.match(PAGE_SCRIPT, literalPattern(decisionResult("deny").body));
  });
});

describe("evidence template", () => {
  it("lists tampered, widened, revoked, and valid records", () => {
    const html = evidenceDocument(css);
    assert.match(html, /Synthetic sample/);
    assert.match(html, /Evidence report/);
    for (const record of sampleEvidence.records) {
      assert.match(html, new RegExp(record.verdictLabel));
      assert.match(html, new RegExp(record.hash));
    }
    assert.deepEqual(evidenceCounts(sampleEvidence.records), { tampered: 1, widened: 1, revoked: 1, valid: 1 });
  });
});

describe("static pages", () => {
  it("matches the generated approval and evidence files", () => {
    assert.equal(readFileSync(approvalHtmlPath(), "utf8"), approvalDocument(css));
    assert.equal(readFileSync(evidenceHtmlPath(), "utf8"), evidenceDocument(css));
  });
});
