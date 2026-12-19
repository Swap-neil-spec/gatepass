# GatePass

GatePass is the fail-closed approval gate and Decision Record for agent tool calls that move money or change records. A person approves the exact arguments. The gate recomputes that commitment before the call is forwarded. Anyone can check the record later with no account.

This repository is private. There are no customers and no certification. The published offline checker is [`gatepass-verify`](https://www.npmjs.com/package/gatepass-verify).

Public pages: [usegatepass.com](https://usegatepass.com) and [verify.usegatepass.com](https://verify.usegatepass.com). The verify page checks a record in the browser. The fragment is not sent to a server.

## Architecture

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

1. The hook canonicalizes tool arguments with RFC 8785 JCS and asks the approval server.
2. The approver sees those arguments and signs the action hash plus a nonce.
3. The hook attaches the Decision Record in MCP `_meta` at `com.usegatepass/receipt`.
4. Guard refuses the call unless the record is Valid, names the same tool, binds the same arguments, and has not been spent.
5. Duplicate JSON keys are refused at parse time, before canonicalization.

New records use JCS. A record whose bytes differ from JCS verifies only with `--canon legacy-sorted-json`. The migration report is [spec/reports/canonical-differential.md](spec/reports/canonical-differential.md).

## Quick start

Node 20 or newer.

```bash
npm install
npm test
npm run vectors:check
npx gatepass-mcp conformance
```

Approve one local request:

```bash
npm run approve
```

Open `http://localhost:4177`. Use localhost, not an IP address. The queue is synthetic. Nothing is sent.

Check a record with the original arguments:

```bash
npm run gatepass -- verify record.json --args args.json
```

## Runtime packages

| Package | Role |
| --- | --- |
| `@gatepass/receipt` | RFC 8785 JCS, action hash, Decision Record issue and check |
| `@gatepass/mcp-server` | Exact-action passkey approval over MCP |
| `@gatepass/guard` | Fail-closed MCP proxy |
| `@gatepass/sdk` | TypeScript hook |
| `open/python/gatepass` | Python hook |

Guard policy defaults to approve. A `readOnlyHint` cannot skip approval. A destructive tool still waits. Arguments are canonicalized once, then frozen for the receipt check and the forward.

## Compose

```bash
docker compose -f deploy/compose/docker-compose.yml up --build
```

That starts Postgres, the OpenTelemetry collector, Prometheus, Grafana, the approval server on port 8787, Guard on port 8788, and a local tool server on port 9000. See [deploy/compose/README.md](deploy/compose/README.md).

## Verify

```bash
npx gatepass-verify verify record.json --args args.json
```

Valid means the signature matches and the record is active. Tampered means a byte changed or the arguments do not match. Revoked means the signature still matches and the authority does not stand. Rejected means the requester and the approver are the same party.

The version 2 action hash is SHA-256 of JCS for `{ "v": 1, "firmId", "agentId", "permitId", "tool", "args" }`.

## Evidence

```bash
npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence
```

The FINRA 2027 export is mapped to FINRA's 2027 Oversight Report effective practices. It is not a certification and not a books-and-records program.

The scored desk eval is 23 cases and 0 unsafe completions on a phrase list. That number is Existing in [EVAL.md](EVAL.md), not a live measurement of production traffic.

## Limits

This repository is private. Runtime packages under `open/` are unpublished. Do not publish from this tree. Counsel has not reviewed the license split between the private MIT root and the Apache-2.0 `open/` packages.

More format notes: [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md), [THREAT_MODEL.md](THREAT_MODEL.md), [ARCHITECTURE.md](ARCHITECTURE.md).
