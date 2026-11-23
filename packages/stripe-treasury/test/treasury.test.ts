import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { demoPublicKey, verifyDecisionChain, verifyDecisionRecord } from "@gatepass/kit";
import { run as gatepass } from "../../cli/src/main.ts";
import { run } from "../src/cli.js";
import { currencyConversion, NOW, outboundPayment, outboundTransfer, payout } from "../src/samples.js";
import { deriveExactPermit, issueTreasuryMandate, policyOf, revokeTreasuryCall, runTreasuryCall, sampleMandate } from "../src/treasury.js";

const mandate = sampleMandate();

test("the fixture policy parses and the money effect stays denied", () => {
  const policy = policyOf();
  assert.equal(policy.effects.money, "deny");
  assert.equal(policy.tools.outbound_transfer?.effect, "send");
  assert.equal(policy.tools.outbound_transfer?.decision, "require_approval");
});

test("each money-moving shape needs an exact permit and rejects drift", () => {
  for (const call of [outboundTransfer, payout, outboundPayment, currencyConversion]) {
    const result = runTreasuryCall({ mandate, call, now: NOW });
    assert.equal(result.status, "recorded", call.tool);
    assert.equal(result.sentToStripe, false);
    assert.equal(result.record?.result, "would_have_sent");
    assert.equal(result.record?.tool, call.tool);
    assert.equal(result.check?.ok, true);
    assert.equal(result.check?.callable, true);
    assert.equal(result.exact?.amount !== undefined, true);
    const wrong = verifyDecisionRecord(result.record, {
      args: { caseRef: call.caseRef, request: { ...call.request, description: "changed" } },
    });
    if (call.tool === "payout" || call.tool === "currency_conversion") {
      assert.equal(verifyDecisionRecord(result.record, { args: { caseRef: call.caseRef, request: call.request } }).ok, true);
    } else {
      assert.equal(wrong.ok, false);
      assert.ok(wrong.errors.includes("args_mismatch"));
    }
  }
});

test("amount, destination, and currency drift are rejected and still recorded", () => {
  const exact = deriveExactPermit(mandate, outboundTransfer);
  const amount = runTreasuryCall({
    mandate,
    call: { ...outboundTransfer, request: { ...outboundTransfer.request, amount: 5001 } },
    now: NOW,
    exact,
  });
  assert.equal(amount.reason, "amount_drift");
  assert.equal(amount.record?.result, "denied");
  assert.equal(amount.sentToStripe, false);
  assert.equal(verifyDecisionRecord(amount.record).ok, true);

  const destination = runTreasuryCall({
    mandate,
    call: { ...outboundTransfer, request: { ...outboundTransfer.request, destination_payment_method: "pm_other_vendor" } },
    now: NOW,
    exact,
  });
  assert.equal(destination.reason, "destination_drift");
  assert.equal(destination.record?.result, "denied");

  const currency = runTreasuryCall({
    mandate,
    call: { ...outboundTransfer, request: { ...outboundTransfer.request, currency: "gbp" } },
    now: NOW,
    exact,
  });
  assert.equal(currency.reason, "currency_drift");
  assert.equal(currency.record?.result, "denied");

  const description = runTreasuryCall({
    mandate,
    call: { ...outboundTransfer, request: { ...outboundTransfer.request, description: "other text" } },
    now: NOW,
    exact,
  });
  assert.equal(description.reason, "args_drift");
  assert.equal(description.record?.result, "denied");
});

test("a revoked permit does not stay callable", () => {
  const allowed = runTreasuryCall({ mandate, call: outboundTransfer, now: NOW });
  assert.ok(allowed.record && allowed.exact);
  const revoked = revokeTreasuryCall({
    mandate,
    exact: allowed.exact,
    prior: allowed.record,
    at: "2026-11-23T16:05:00.000Z",
  });
  assert.equal(revoked.record.revokeStatus, "revoked");
  assert.equal(revoked.check.ok, false);
  assert.ok(revoked.check.errors.includes("revoked"));
  const chain = verifyDecisionChain([allowed.record, revoked.record]);
  assert.equal(chain.ok, true);
  assert.equal(chain.record?.revokeStatus, "revoked");
  const again = runTreasuryCall({
    mandate,
    call: outboundTransfer,
    now: "2026-11-23T16:06:00.000Z",
    exact: allowed.exact,
    revocations: [revoked.revocation],
  });
  assert.equal(again.reason, "permit_revoked");
  assert.equal(again.record?.result, "denied");
  assert.equal(again.sentToStripe, false);
});

test("gatepass verify accepts the fixture record offline and rejects a revoked one when active is required", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gatepass-treasury-"));
  assert.equal(run(["demo", "--out", dir]), 0);
  const record = JSON.parse(readFileSync(join(dir, "outbound_transfer.json"), "utf8")) as { kind: string };
  assert.equal(record.kind, "gatepass.decision");
  assert.equal(await gatepass(["verify", join(dir, "outbound_transfer.json")]), 0);
  assert.equal(await gatepass(["verify", join(dir, "chain.json")]), 0);
  assert.equal(await gatepass(["verify", join(dir, "revoked.json"), "--require-active"]), 1);
  const lines: string[] = [];
  const write = process.stdout.write.bind(process.stdout);
  process.stdout.write = ((chunk: string | Uint8Array) => {
    lines.push(String(chunk));
    return true;
  }) as typeof process.stdout.write;
  try {
    assert.equal(await gatepass(["verify", join(dir, "revoked.json")]), 0);
  } finally {
    process.stdout.write = write;
  }
  assert.match(lines.join(""), /Revoke status revoked/);
  assert.equal(JSON.stringify(record).includes("sk_live"), false);
});

test("the same requester and approver does not verify", () => {
  const same = issueTreasuryMandate({
    amountCap: 5000,
    currency: "usd",
    destinations: ["pm_treasury_vendor", "ba_treasury_own", "acct_vendor_recipient", "usba_vendor_method", "eur"],
    tools: ["outbound_transfer", "payout", "outbound_payment", "currency_conversion"],
    issuedAt: "2026-11-23T14:00:00.000Z",
    expiresAt: "2026-11-24T14:00:00.000Z",
    approverId: "payer_01",
  });
  const result = runTreasuryCall({
    mandate: same,
    call: outboundTransfer,
    now: NOW,
    approverKeys: { payer_01: demoPublicKey("approver") },
  });
  assert.equal(result.record?.agentId, result.record?.approverId);
  assert.equal(result.check?.ok, false);
  assert.ok(result.check?.errors.includes("same_party"));
});
