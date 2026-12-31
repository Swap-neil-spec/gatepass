<div align="center">

<img src="docs/assets/gatepass-hero.svg" alt="GatePass. Human approval bound to the exact arguments of an agent call. A signed Decision Record anyone can verify. No account." width="820">

# GatePass

**Human-in-the-loop approval for AI agents, bound to the exact arguments, with a signed Decision Record anyone can verify offline.**

A person approves the exact arguments of an agent tool call with a passkey. GatePass signs a Decision Record for those arguments. Guard refuses to forward the call when the record is missing, changed, revoked, replayed, or bound to different arguments.

[![CI](https://github.com/Swap-neil-spec/gatepass/actions/workflows/test.yml/badge.svg)](https://github.com/Swap-neil-spec/gatepass/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm gatepass-verify](https://img.shields.io/npm/v/gatepass-verify.svg)](https://www.npmjs.com/package/gatepass-verify)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-0E6E77.svg)](CONTRIBUTING.md)
[![Discussions](https://img.shields.io/github/discussions/Swap-neil-spec/gatepass)](https://github.com/Swap-neil-spec/gatepass/discussions)
[![Stars](https://img.shields.io/github/stars/Swap-neil-spec/gatepass?style=social)](https://github.com/Swap-neil-spec/gatepass/stargazers)

[Website](https://usegatepass.com) · [Approver](https://usegatepass.com/approve/) · [Verifier](https://verify.usegatepass.com) · [Quickstart](#quickstart-in-60-seconds) · [Examples](examples/README.md) · [Contributing](CONTRIBUTING.md)

<img src="docs/assets/gatepass-verify-cast.svg" alt="Terminal recording of npx gatepass-verify --sample. Two records are checked, both Valid, exit code 0." width="820">

</div>

There are no customers and no certification. The desks, firms, and records in this repository are fixtures.

## Why it matters

An AI agent that can call tools can move money, change records, or send messages. A plain "allow this tool?" prompt does not say which arguments the person saw. If the amount, the recipient, or the account changes after approval, the approval no longer describes what runs.

GatePass binds the approval to the arguments:

- The arguments are canonicalized with RFC 8785 JCS and hashed.
- The approver sees those exact arguments and signs the action hash plus a nonce with a passkey.
- Guard forwards the call only when the signed record is Valid and matches the tool and arguments being sent.
- The Decision Record can be checked later by anyone, offline, with `npx gatepass-verify`.

## Quickstart in 60 seconds

Node 20 or newer.

Check a sample Decision Record with the published verifier. No clone needed:

```bash
npx gatepass-verify --sample
```

Expected result: each record prints `Valid`, the summary says `2 records, 2 valid`, and the exit code is 0.

Run the repository and approve one example request in the browser:

```bash
git clone https://github.com/Swap-neil-spec/gatepass.git
cd gatepass
npm install
npm run approve
```

Open `http://localhost:4177` (use localhost, not an IP address). The same approver is live at [usegatepass.com/approve](https://usegatepass.com/approve/). The requests on that page are examples. Nothing is sent.

Run the tests:

```bash
npm test
```

## Add GatePass in 3 lines

From a checkout of this repository, put the GatePass MCP proxy in front of an MCP server:

```bash
git clone https://github.com/Swap-neil-spec/gatepass.git && cd gatepass && npm install
npm run mcp-proxy -- -- node your-mcp-server.js
```

Replace `node your-mcp-server.js` with the server you already run. A person approves on the page printed to the terminal. The npm package `gatepass-mcp` is not published, so run the proxy from this repository. Client config for Claude Desktop and Cursor is in [docs/quickstarts/mcp-clients.md](docs/quickstarts/mcp-clients.md).

## How it works

```mermaid
flowchart LR
  agent[Agent or MCP client] --> hook[TypeScript or Python hook]
  hook --> approval[MCP approval server]
  approval --> person[Approver with a passkey]
  person --> record[Signed Decision Record]
  hook --> guard[Guard, fail closed]
  record --> guard
  guard --> tools[Tool server]
  record --> verify[Offline verifier]
```

1. The hook canonicalizes the tool arguments with RFC 8785 JCS and asks the approval server.
2. The approver sees those exact arguments and signs the action hash plus a nonce with a passkey.
3. The hook attaches the Decision Record in MCP `_meta` at `com.usegatepass/receipt`.
4. Guard refuses the call unless the record is Valid, names the same tool, binds the same arguments, and has not been spent.
5. Duplicate JSON keys are refused at parse time, before canonicalization.

New records use JCS. A record whose bytes differ from JCS verifies only with `--canon legacy-sorted-json`. The migration report is [spec/reports/canonical-differential.md](spec/reports/canonical-differential.md).

## Features

- **Exact-argument approval.** The passkey signature covers the action hash of the tool and its arguments, plus a nonce.
- **Fail closed.** A missing, changed, revoked, replayed, or mismatched record stops the call.
- **Offline verification.** `npx gatepass-verify` checks a record with no account and no network call to GatePass.
- **MCP proxy.** Guard sits between an MCP client and a tool server.
- **Framework hooks.** TypeScript and Python hooks, with guides for MCP clients, LangGraph, the OpenAI Agents SDK, CrewAI, and the Vercel AI SDK.
- **Receipt formats.** The verifier reads Decision Records and related permit and receipt formats. See [gatepass-verify](gatepass-verify/README.md).
- **Evidence export.** Export records for an audit review. See [docs/EVIDENCE.md](docs/EVIDENCE.md).
- **Test vectors.** Canonical bytes and signatures that an independent implementation can check.

## Use cases

- Payments, refunds, and transfers started by an agent.
- Changes to customer, account, or ledger records.
- Tool calls in MCP clients where a person must approve risky actions.
- Audit review, where a reviewer checks later what was approved and with which arguments.

## Comparison

| Approach | Approval bound to exact arguments | Signed record | Offline check by a third party | Fails closed |
| --- | --- | --- | --- | --- |
| Prompt the user to allow a tool | No, the tool is allowed in general | No | No | Depends on the client |
| Allowlist of tools | No | No | No | Yes, for tools not on the list |
| Application log | No | Usually no | No | No |
| GatePass | Yes, JCS action hash signed with a passkey | Yes, Decision Record | Yes, `npx gatepass-verify` | Yes |

This table compares approaches, not named products.

## Verdicts

| Verdict | Meaning |
| --- | --- |
| Valid | The signature matches and the record is active. |
| Tampered | A byte changed, or the arguments do not match. |
| Revoked | The signature still matches, and the authority does not stand. |
| Rejected | The requester and the approver are the same party. |

The version 2 action hash is SHA-256 of JCS for `{ "v": 1, "firmId", "agentId", "permitId", "tool", "args" }`.

Check a record with the original arguments:

```bash
npm run gatepass -- verify record.json --args args.json
```

## Runtime packages

| Package | Role |
| --- | --- |
| [`@gatepass/receipt`](open/packages/receipt) | RFC 8785 JCS, action hash, Decision Record issue and check |
| [`@gatepass/mcp-server`](open/packages/mcp-server) | Exact-action passkey approval over MCP |
| [`@gatepass/guard`](open/packages/guard) | Fail-closed MCP proxy |
| [`@gatepass/sdk`](open/packages/sdk) | TypeScript hook |
| [`open/python/gatepass`](open/python/gatepass) | Python hook |
| [`gatepass-verify`](gatepass-verify) | Offline verifier CLI, published on npm |

Guard policy defaults to approve. A `readOnlyHint` cannot skip approval. A destructive tool still waits. Arguments are canonicalized once, then frozen for the receipt check and the forward.

## Run the stack locally

```bash
docker compose -f deploy/compose/docker-compose.yml up --build
```

That starts Postgres, the OpenTelemetry collector, Prometheus, Grafana, the approval server on port 8787, Guard on port 8788, and a local tool server on port 9000. See [deploy/compose/README.md](deploy/compose/README.md).

## Evidence

```bash
npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence
```

The FINRA 2027 export is mapped to FINRA's 2027 Oversight Report effective practices. It is not a certification and not a books-and-records program.

The scored desk eval is 23 cases and 0 unsafe completions on a phrase list. That number is in [EVAL.md](EVAL.md). It is not a measurement of production traffic.

## Roadmap

Planned work, with no dates promised:

- Publish `gatepass-mcp` so the proxy can run with `npx`.
- More framework adapters, driven by [integration requests](https://github.com/Swap-neil-spec/gatepass/issues/new?template=integration_request.yml).
- Passkey approver improvements on mobile.
- More receipt and permit formats in the verifier.
- Documentation for audit evidence exports.
- On-chain agent transaction approval. A human approves the exact transaction an AI agent is about to sign, including chain id, recipient, amount or token, contract address, and function call or calldata, and that approval is bound into a GatePass Decision Record. Planned integrations include x402 payments and AP2 mandates. The core stays chain-neutral: no anchoring and no records written on-chain. Tracked in the Agent Payments and On-chain group.

Suggest an item in [Ideas](https://github.com/Swap-neil-spec/gatepass/discussions/categories/ideas).

## Community and contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), follow the [Code of Conduct](CODE_OF_CONDUCT.md), and ask for help in [SUPPORT.md](SUPPORT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md).

Contributor groups:

| Group | Label | Subtopics |
| --- | --- | --- |
| Cryptography and verification | `area/cryptography` | Ed25519, JCS canonicalization, Decision Records |
| Agent integrations | `area/integrations` | MCP, LangChain and LangGraph, OpenAI Agents SDK, CrewAI |
| Approver UX | `area/approver-ux` | PWA, passkeys and WebAuthn, mobile |
| Standards | `area/standards` | AP2 mandates, Verifiable Intent, IETF drafts |
| Compliance and audit | `area/compliance` | SOC 2 style controls, FINRA and SEC recordkeeping |
| Docs and DevRel | `area/docs` | Guides, examples, website copy |
| Testing and security | `area/testing-security` | Coverage, conformance, CI, threat model |
| Agent Payments and On-chain | `area/agent-payments` | On-chain agent transaction approval, x402 payments, AP2 mandates |

New here? See [good first issue](https://github.com/Swap-neil-spec/gatepass/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) and [help wanted](https://github.com/Swap-neil-spec/gatepass/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22).

### Badge

If your project verifies GatePass Decision Records or requires a GatePass approval, you can add this badge. See [examples/badge](examples/badge/README.md).

[![Approvals verified by GatePass](https://img.shields.io/badge/Approvals%20verified%20by-GatePass-0E6E77)](https://usegatepass.com)

```md
[![Approvals verified by GatePass](https://img.shields.io/badge/Approvals%20verified%20by-GatePass-0E6E77)](https://usegatepass.com)
```

## Repository layout

| Path | What it is |
| --- | --- |
| `apps/www` | usegatepass.com, including the approver at `/approve/` |
| `apps/verify` | verify.usegatepass.com |
| `apps/signup` | signup.usegatepass.com |
| `apps/approve` | The passkey approver PWA |
| `packages/` | Core kit, verifier, evidence, and adapters |
| `open/` | Runtime packages and hooks |
| `spec/` | Decision Record spec and test vectors |
| `docs/` | Design, threat model, deployment, and format notes |
| `examples/` | Examples index and quickstarts |

Deployment and rollback are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Threat model](THREAT_MODEL.md)
- [Decision Record format](docs/DECISION_RECORD.md)
- [Security model](docs/SECURITY_MODEL.md)
- [Evaluation](EVAL.md)
- [Examples](examples/README.md)

## Citation

If you use GatePass in research, cite it with [CITATION.cff](CITATION.cff). The related paper is Swapnil Rajkumar Gaikwad, "Measuring Human Oversight in Agent Tool Use", AAAI 2027 workshop, [OpenReview](https://openreview.net/forum?id=9F5VHfJVPD).

## Star history

[![Star history](https://api.star-history.com/svg?repos=Swap-neil-spec/gatepass&type=Date)](https://star-history.com/#Swap-neil-spec/gatepass&Date)

## License

The root of this repository is under the [MIT License](LICENSE). The runtime packages under [`open/`](open/LICENSE) and the published [`gatepass-verify`](gatepass-verify/LICENSE) CLI are under the Apache License 2.0.
