# Contributing

Node 20 or newer. From a checkout:

```bash
npm install
npm test
```

`npm run quickstart` is the first run. It uses Sample data and sends nothing.

## Copy

New user-facing text has no em dashes. Call sample data Sample. Do not describe a run as a demonstration. Do not revive a retired product name. Do not invent users, stars, logos, or any traction number.

The brand on the check page is Record of Trust. Keep it.

## Package name

`@gatepass/mcp-proxy` is a placeholder. Neil has not approved a public npm name. Do not publish, and do not make this repo public.

## Tests

The proxy tests cover approve, deny, tamper, hold, and an exact-args mismatch. If you change the gate, extend those tests. `npm run build` typechecks the workspaces.

The Decision Record shape lives in `@gatepass/kit`. Extra fields fail the check. Do not invent a second file format.
