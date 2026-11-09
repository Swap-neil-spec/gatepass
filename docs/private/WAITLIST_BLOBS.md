# Waitlist product field (ops)

This note is for operators. It is not a public page.

Store name: `gatepass-waitlist` (Netlify Blobs).

Dedup key: email + product. The same address can be on the GatePass list and the Mars list. A second post for the same pair is a duplicate and is not written again.

Blob key: `{product}:{lowercase email}`

Examples: `gatepass:ada@firm.example`, `mars:ada@firm.example`

JSON value:

- `email`
- `product` (`gatepass` or `mars`)
- `role`
- `at`
- `company`, `useCase`, `agentStack`, `actionsPerDay` when the person sent them

Unknown `product` strings are stored as `gatepass`. The allowlist is `gatepass` and `mars`.

Legacy keys are a bare email with no colon, written before this field existed. If the JSON has no `product`, treat the row as `gatepass`.

## List Mars rows

1. List keys in the Blobs store `gatepass-waitlist`.
2. Get each JSON value.
3. Keep rows where `product === "mars"` (or the key starts with `mars:`).

Laptop file mode is `apps/signup/data/waitlist.jsonl`, one JSON object per line. Filter the same way.

Neon table `gatepass_waitlist`, primary key `(email, product)`:

```sql
SELECT email, role, agent_stack, actions_per_day, created_at
FROM gatepass_waitlist
WHERE product = 'mars';
```

## Cloudflare KV

Binding name: `WAITLIST`. Namespace title: `gatepass-waitlist`. The namespace id is in `apps/signup/wrangler.toml`.

Keys and JSON values match this blob store. Dedup is still email + product.

Import with `node scripts/import-waitlist-to-kv.mjs export.json`. The file is a JSON array of `{store, key, value}`. Only rows whose `store` is `gatepass-waitlist` are written. A key that already exists is left unchanged. The script prints counts only.

## Confirmation email

`queueWaitlistConfirm` in `apps/signup/server/confirm.ts` returns `channel: "in_app"`, `sent: false`, `reason: "mail_provider_unconfigured"`.

The signup page shows that confirmation in the browser. No mail provider is configured. Do not invent an API key for one.
