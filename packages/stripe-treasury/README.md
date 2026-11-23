# Stripe Treasury fixture adapter

23 November 2026. Stripe enforces the limit; GatePass gives you the receipt your auditor can verify offline.

This package wraps four money-moving call shapes so each one needs an exact-argument GatePass permit derived from a playbook mandate. The mandate carries an amount cap, one currency, a destination allowlist, and an expiry. The permit binds one call. A later change to the amount, the destination, or the currency is rejected. The Decision Record is what `gatepass verify` checks, with no account and no network. Revocation is a later record. The earlier signature stays.

Nothing in this package calls Stripe. There is no API key, no agent key, and no MCP session. The calls are fixtures. Stripe is not a partner, not a customer, and not a certification. This is not production use. The public post read for the limit language is [Give your agents controlled access to analyze your data and move funds](https://stripe.com/blog/give-your-agents-controlled-access-to-analyze-your-data-and-move-funds) (19 November 2026). The tool names on [Treasury for agents](https://docs.stripe.com/treasury/agents) are `transfer_money`, `send_money`, and `convert_currency`. That page does not publish their argument schemas. The bodies below are the public REST shapes, used as illustrative stand-ins for those arguments.

The kit hard-denies the `money` effect. These tools are recorded as `send`, so an approval becomes `would_have_sent`. That result means the gate allowed the exact arguments. It does not mean a transfer was created.

## Shapes

| Tool here | Illustrative of | Amount | Currency | Destination |
| --- | --- | --- | --- | --- |
| `outbound_transfer` | `POST /v1/treasury/outbound_transfers` (legacy v1) | `amount`, integer minor units | `currency` | `destination_payment_method` |
| `payout` | `POST /v1/payouts` | `amount` | `currency` | `destination` (required here; optional in the Stripe reference) |
| `outbound_payment` | `POST /v2/money_management/outbound_payments`, Stripe-Version 2026-01-28.preview | `amount.value` | `amount.currency` and `from.currency` | `to.recipient`, and `to.payout_method` when present |
| `currency_conversion` | `POST /v2/money_management/currency_conversions`, example Stripe-Version 2026-06-24.preview | `from.amount.value` | `from.amount.currency` | `to.currency` |

`destination_payment_method_data` is not accepted. A bank-account hash was not copied, because the field split between the v1 transfer and the agent tool is not published. Currency conversion does not check a bought amount. Stripe computes that at execution, and this adapter does not call Stripe. Payout Intents (`2026-11-18.preview`) are not modeled.

The mandate cap is an inclusive maximum in minor units of the mandate currency. The exact permit is not a cap. 4999 does not match a permit for 5000.

## Run

From the repo root. The signer is the public sample key. Nothing is sent.

```bash
npm run treasury -- demo --out /tmp/gatepass-treasury
npm run gatepass -- verify /tmp/gatepass-treasury/outbound_transfer.json
npm run gatepass -- verify /tmp/gatepass-treasury/chain.json
npm run gatepass -- verify /tmp/gatepass-treasury/revoked.json --require-active
```

The first verify line starts with `Verified` and names the sample key. The chain verify names revoke status `revoked` and still exits 0, because the signature matches. `--require-active` exits 1. `amount-drift.json` is a denied Decision Record for a one-unit change. `sent_to_stripe` is not a field on that record. The adapter's own result says nothing was sent.

A call with no `caseRef`, or a `caseRef` outside `[A-Z0-9-]{4,32}`, does not become a Decision Record. The kit receipt requires one. AER-1 says a rejected call still gets a receipt. That gap is here: the attempt is rejected, and no record is signed.

`verifyDecisionRecord` sets `callable` from the revoke bit and the `revoked` result, not from `denied`. A denied record can report `callable: true`. Read `result`. The denied call was not allowed.
