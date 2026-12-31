# GatePass

**Fail-closed approval and a verifiable Decision Record for AI agent actions that move money or change records.**

A person approves the exact arguments of a tool call. GatePass signs a Decision Record for those arguments. Guard refuses to forward the call when the record is missing, changed, revoked, replayed, or bound to different arguments. Anyone can check the record later, offline, with no account.

[![npm gatepass-verify](https://img.shields.io/npm/v/gatepass-verify.svg)](https://www.npmjs.com/package/gatepass-verify)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Website: [usegatepass.com](https://usegatepass.com) · Approver: [usegatepass.com/approve](https://usegatepass.com/approve/) · Verifier: [verify.usegatepass.com](https://verify.usegatepass.com) · CLI: [gatepass-verify](https://github.com/Swap-neil-spec/gatepass-verify)

There are no customers and no certification. The desks, firms, and records in this repository are fixtures.

## How it works

```mermaid
flowchart LR
  agent[Agent or MCP client] --> hook[TypeScript or Python hook]
  hook --> approval[MCP approval server]
  approval --> person[Approver]
  person --> record[Decision Record]
  hook --> guard[Guard]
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

## Quick start

Node 20 or newer.

```bash
git clone https://github.com/Swap-neil-spec/gatepass.git
cd gatepass
npm install
npm test
```

Check a record from the command line with the published verifier:

```bash
npx gatepass-verify --sample
```

Approve one example request in the browser:

```bash
npm run approve
```

Open `http://localhost:4177` (use localhost, not an IP address). The same approver is live at [usegatepass.com/approve](https://usegatepass.com/approve/). The requests on that page are examples. Nothing is sent.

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

## Verdicts

| Verdict | Meaning |
| --- | --- |
| Valid | The signature matches and the record is active. |
| Tampered | A byte changed, or the arguments do not match. |
| Revoked | The signature still matches, and the authority does not stand. |
| Rejected | The requester and the approver are the same party. |

The version 2 action hash is SHA-256 of JCS for `{ "v": 1, "firmId", "agentId", "permitId", "tool", "args" }`.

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

Deployment and rollback are in [docs/DEPLOY.md](docs/DEPLOY.md).

## Documentation

- [Architecture](ARCHITECTURE.md)
- [Threat model](THREAT_MODEL.md)
- [Decision Record format](docs/DECISION_RECORD.md)
- [Security model](docs/SECURITY_MODEL.md)
- [Evaluation](EVAL.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

The root of this repository is under the [MIT License](LICENSE). The runtime packages under [`open/`](open/LICENSE) and the published [`gatepass-verify`](gatepass-verify/LICENSE) CLI are under the Apache License 2.0.
