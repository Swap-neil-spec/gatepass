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

The npm name is `gatepass-mcp`. The runtime packages under `open/` are not published to npm. Do not publish them.

## Tests

The proxy tests cover approve, deny, tamper, hold, and an exact-args mismatch. If you change the gate, extend those tests. `npm run build` typechecks the workspaces.

The Decision Record shape lives in `@gatepass/kit`. Extra fields fail the check. Do not invent a second file format.

## How to contribute

1. Find a task. Start with [good first issue](https://github.com/Swap-neil-spec/gatepass/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) or [help wanted](https://github.com/Swap-neil-spec/gatepass/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22), or ask in [Discussions](https://github.com/Swap-neil-spec/gatepass/discussions).
2. Comment on the issue so others know you are working on it.
3. Fork the repository, create a branch, and make the change.
4. Run `npm test` and `npm run build`.
5. Open a pull request and fill in the template. A maintainer reviews it.

By contributing, you agree that your contribution is licensed under the license of the directory you change: MIT at the root, Apache-2.0 under `open/` and `gatepass-verify/`.

Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md). Questions go to [SUPPORT.md](SUPPORT.md).

## Contributor groups

Pick the group closest to what you want to work on. Each group lists its area label, the paths it owns, and a short start-here list. The maintainer of every area is @Swap-neil-spec, as recorded in [.github/CODEOWNERS](.github/CODEOWNERS).

### Cryptography and verification

Label: `area/cryptography`

Subtopics: Ed25519 signatures, RFC 8785 JCS canonicalization, action hashes, Decision Record chains, revocation.

Paths: `packages/kit`, `packages/verifier`, `packages/cli`, `open/packages/receipt`, `gatepass-verify`, `spec`

Start here:

- Read [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md) and [spec/reports/canonical-differential.md](spec/reports/canonical-differential.md).
- Run `npm run vectors:check`.
- Look at the verifier tests in `gatepass-verify/test`.

### Agent integrations

Label: `area/integrations`

Subtopics: MCP proxy and server, LangGraph, OpenAI Agents SDK, Claude Agent SDK, Anthropic Messages API, CrewAI, NeMo.

Paths: `packages/mcp-proxy`, `packages/mcp-gatepass`, `open/packages/mcp-server`, `open/packages/guard`, `open/packages/sdk`, `open/adapters`, `open/python`, `examples`

Start here:

- Read [open/adapters/README.md](open/adapters/README.md) and [docs/quickstarts](docs/quickstarts).
- Run `npm run test:adapters`.
- Run `npx gatepass-mcp conformance`.

### Approver UX

Label: `area/approver-ux`

Subtopics: the approver PWA, passkeys and WebAuthn, mobile layout, accessibility, the public site.

Paths: `apps/approve`, `apps/www`, `packages/ui`

Start here:

- Run `npm run approve` and open `http://localhost:4177`.
- Read [apps/approve/README.md](apps/approve/README.md).
- Try the live approver at [usegatepass.com/approve](https://usegatepass.com/approve/).

### Standards

Label: `area/standards`

Subtopics: AP2 mandates, Verifiable Intent, HAPS, ACTION-v1, Keel Permit, IETF drafts for decision receipts and permit profiles.

Paths: `gatepass-verify/src`, `gatepass-verify/fixtures`, `packages/decision-receipt`, `packages/keel-permit-map`, `packages/aqta-action`, `packages/aap-adapter`, `packages/aer1`

Start here:

- Read [gatepass-verify/README.md](gatepass-verify/README.md) and the format table in it.
- Run `npx gatepass-verify --sample`.

### Compliance and audit

Label: `area/compliance`

Subtopics: evidence bundles, FINRA 2027 practice mapping, recordkeeping exports, SOC 2 style control mapping.

Paths: `packages/evidence`, `docs/EVIDENCE.md`

Start here:

- Read [docs/EVIDENCE.md](docs/EVIDENCE.md).
- Run `npm run gatepass -- evidence --agent drafter-02 --from 2026-10-28 --to 2026-10-28 --out /tmp/gatepass-evidence`.

### Docs and DevRel

Label: `area/docs`

Subtopics: README and guides, quickstarts, examples, diagrams, website copy.

Paths: `README.md`, `docs`, `examples`, `*.md`

Start here:

- Follow the quickstart in the README on a clean machine and note anything unclear.
- Read [examples/README.md](examples/README.md).

### Testing and security

Label: `area/testing-security`

Subtopics: test coverage, conformance and bypass tests, CI workflows, dependency hygiene, threat model.

Paths: `.github`, `THREAT_MODEL.md`, `SECURITY.md`, test folders across the repository

Start here:

- Read [THREAT_MODEL.md](THREAT_MODEL.md) and [SECURITY.md](SECURITY.md).
- Run `npm test` and `npm audit --omit=dev --audit-level=moderate`.

### Agent Payments and On-chain

Label: `area/agent-payments`

Subtopics: on-chain agent transaction approval, EVM transaction canonicalization, decoded calldata in the approver, x402 payments, AP2 mandates.

The core stays chain-neutral. This group does not add anchoring or write records on-chain.

Paths: roadmap item. New files should live under `spec`, `apps/approve`, and `gatepass-verify` unless a maintainer says otherwise.

Start here:

- Read the roadmap item in the README.
- Read [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md).
- Look for issues labeled `area/agent-payments`.
