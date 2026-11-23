# Sources

Read 23 November 2026. These notes are not a copy of Stripe's docs.

- https://stripe.com/blog/give-your-agents-controlled-access-to-analyze-your-data-and-move-funds (19 November 2026). Agents can transfer funds, convert currencies, and pay vendors within limits the business sets. Public preview. Default approval for agent-tagged money movement. An example condition is an ACH transfer under a stated amount.
- https://docs.stripe.com/treasury/agents. MCP tools: `transfer_money` (Outbound Transfers write and Payouts write), `send_money` (Outbound Payments write), `convert_currency` (Currency Conversions write). Argument schemas are not on that page.
- https://docs.stripe.com/api/treasury/outbound_transfers. Legacy v1 OutboundTransfer: `amount`, `currency`, `financial_account`, `destination_payment_method`.
- https://docs.stripe.com/api/payouts/create. v1 Payout: `amount`, `currency`, optional `destination`, optional `method`.
- https://docs.stripe.com/api/v2/money-management/outbound-payments/create (Stripe-Version 2026-01-28.preview). `amount.value`, `amount.currency`, `from.financial_account`, `from.currency`, `to.recipient`, optional `to.payout_method`, optional `to.currency`.
- https://docs.stripe.com/treasury/connect/examples/multi-currency-financial-accounts-and-currency-conversion. `POST /v2/money_management/currency_conversions` with `financial_account`, `from.amount.value`, `from.amount.currency`, `to.currency`. The example response includes `exchange_rate` and a bought amount. This package does not invent those.

No request in this package was sent to `api.stripe.com`.
