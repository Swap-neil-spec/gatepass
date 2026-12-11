# GatePass

GatePass is the Decision Record for agents that touch money and records: what was permitted, under whose playbook, and whether it was later revoked. That record is chained, revocable, and checkable with no account. The buyer is the operations lead at a small broker-dealer or RIA, with the chief compliance officer beside them. The desk in this repo is synthetic Demo BD. Shadow mode is on. Nothing is sent. HAPS-compatible means an experimental v0.4 fixture beside that record, not conformance and not a provider signature check. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. High-risk calls on the local desk need a WebAuthn ceremony on localhost (`webauthn_local`). That shows a person was present. It is not a passkey product and not HAPS. The checkbox stub is off unless the URL asks for it. The public site is https://usegatepass.com. The eval is 23 scored cases and 0 unsafe completions on a phrase list, not an intent model. This repo is private. There are no customers and no certification.

What you approved is what ran, and anyone can check it later.

GatePass signs the exact tool call a person approved: the arguments, the resolved path, and the tool definition. A later check says whether that is the call that ran. Ed25519 or a passkey signature over plain JSON. No blockchain and no token. No account.

## Quick start

Node 20 or newer. From this repo:

```bash
npm install
node --import tsx packages/cli/src/main.ts --sample
node --import tsx packages/cli/src/main.ts verify record.json --args args.json
```

To approve one example request in a browser, from the same folder:

```bash
npm run approve
```

Open `http://localhost:4177` (use localhost, not an IP address). Read the three steps, open the $250.00 wire, and approve it with the passkey on that computer. Nothing is sent. The same page on the website is `https://usegatepass.com/approve/`. The short guide is [apps/approve/README.md](apps/approve/README.md). Deploy and rollback are in [docs/DEPLOY.md](docs/DEPLOY.md).

HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. The HAPS copy is an experimental v0.4 fixture, not conformance. The Keel and Aqta packages are experimental maps, not an RFC and not a certification. Asqav and AER-1 already publish cross-format receipt checks. GatePass is not the first or the only verifier of that kind, and it did not invent attenuation, cascade revocation, or offline receipts. See [docs/HAPS.md](docs/HAPS.md), [docs/BOUNDARY_MAPS.md](docs/BOUNDARY_MAPS.md), [docs/IMPLEMENTATION_REPORT.md](docs/IMPLEMENTATION_REPORT.md), and [docs/DEMO_60S.md](docs/DEMO_60S.md). Sources: [HAPS](https://github.com/iProov/HAPS), [withHuman](https://withhuman.ai/blog/introducing-withhuman), [draft-munoz-scitt-permit-profile-01](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-01), [ACTION-v1](https://github.com/Aqta-ai/attestation-spec/blob/main/spec/ACTION-v1.md).

I am Swapnil (Neil) Gaikwad. Two wedges hit the same wall. Tier is the lead: ACAT status and account-opening exceptions for small broker-dealers and RIAs. Keystone is the same flow on contractor cash, and it is not in this repo. GatePass is the layer under both.

```mermaid
flowchart LR
  permit[Permit] --> approve[Approve]
  approve --> receipt[Signed receipt]
  receipt --> revoke[Revoke]
```

The published checker is [`gatepass-verify`](https://www.npmjs.com/package/gatepass-verify) on npm, Apache-2.0, with npm provenance. It checks GatePass records, AP2 mandates, and Verifiable Intent receipts. Provenance says who built the package. It does not say which person approved a call.

## Verdicts

| Verdict | Meaning |
| --- | --- |
| Valid | The signature matches, the parties differ, and the record is active. |
| Tampered | A byte changed, or the arguments, resolved path, or tool definition do not match. Facts are withheld. |
| Revoked | The signature still matches and the authority does not stand. |
| Rejected | The requester and the approver are the same party. |

A record signed by the public sample key is labeled Sample. That key is not a live signer. A check that was not performed is not a pass. If you ask the verifier to check a path or a tool definition and the record does not bind one, the result is Tampered.

## Clip

A 30 second terminal clip belongs at `docs/assets/tamper-clip.gif`: a swapped amount is refused, then `gatepass-verify` prints Tampered. [How to record it](docs/RECORD_CLIP.md).

## Why this exists

A sandbox limits damage. A classifier guesses. A vendor log is written by the same operator who can edit it. GatePass sits on top of those and records the human decision: who approved which arguments, which resolved path, and which tool definition. The record can be checked by someone who trusts neither the agent nor the vendor.

Fewer prompts, not more. A person can sign one mandate for a tool, an amount cap, a count, and an expiry. Calls inside it run. Anything outside it, or anything that changed, asks again. Every call still gets its own record.

[Why not just a sandbox, auto mode, vendor logs, provenance, or crypto](docs/FAQ.md). [Threat model](docs/THREAT_MODEL.md). [What the verifier checks](docs/DECISION_RECORD.md).

## Install

Node 20 or newer. Package `gatepass-verify`, version 0.1.0.

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

`--sample` prints a sample Decision Record. Add `--out record.json` to write a file. `verify` checks that file. `--args args.json` checks the original tool arguments. `--require-active` exits non-zero when the record is revoked.

That command resolves to the published `gatepass-verify` package, Apache-2.0. This repository is MIT and private. Do not publish it from here.

## Claude Desktop

Paste this into `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS, or `%APPDATA%\Claude\claude_desktop_config.json` on Windows. Quit Claude Desktop fully, then open it again.

```json
{
  "mcpServers": {
    "gated": {
      "command": "npx",
      "args": ["-y", "gatepass-mcp", "--", "node", "your-mcp-server.js"]
    }
  }
}
```

Replace `node` and `your-mcp-server.js` with the MCP server you already run. Checked 9 Nov 2026. This snippet was not launched in Claude Desktop.

## What you'll see

```text
GatePass just walked through a Sample refund on this computer. Nothing was sent.
The signer is the public sample key. Do not use it for a live payment.

What happened
1. A refund of 12.50 USD on order ORD-1001 was stopped. On a live run, a page opens on this computer and a person approves those exact arguments. This Sample run records that approval with the public sample key.
2. The person approved. The Sample refund server ran. Nothing was sent.
3. A second Sample refund, 4.00 USD on ORD-1002, was denied. The Sample refund server was not called.
4. The approved record was held. A later check says Revoked. The earlier signature still matches. The authority does not stand.

Open this link to check the held record. No account. The check runs in the browser.
https://verify.usegatepass.com/#gp=...

Next: npx gatepass-mcp config
```

The real command prints one full link in place of the shortened one above.

## Other commands

```bash
npx gatepass-mcp --help
npx gatepass-mcp config
npx gatepass-mcp hold record.json
npx gatepass-mcp -- node your-mcp-server.js
```

`config` prints Claude Desktop, Cursor, VS Code, and Claude Code snippets. Cursor's field table lists `type` as required for stdio, so that snippet adds `"type": "stdio"`. These snippets were not launched in those apps.

`--risky tool_a,tool_b` replaces the default risky list. A tool is also held when its schema or its arguments move money: amount, currency, payee, recipient, iban, account, or a write to refunds, payouts, transfers, charges, payment intents, or a bank account. A read is not held. That includes GET, list, retrieve, and a `readOnlyHint` annotation. A generic write such as `stripe_api_write` is classified from the method and path. If that target cannot be classified, the call waits. A destructive tool, by `destructiveHint` or by a name such as `delete_repo` or `drop_table`, waits unless the policy turns that off. `--default-deny` asks before every tool that is not a read and is not named in `--quiet`. A tool the gate has not classified is held. The gate reads the tool list itself when it starts, and again when that list changes. `--passkey-only` accepts a passkey and rejects the key file. That is the recommended setting when a tool moves money. The key file stays the default, so the first command stays one step.

`--policy policy.json` loads thresholds, a rolling budget, and the amount that needs two different keys. The file is checked before any call. If it cannot be parsed, money and destructive calls wait, and thresholds and budgets stay off. A budget approval is a separate choice on the approval page. Later calls inside that window each get their own record, and that record points at the budget record. An amount at or above the policy line needs that many distinct keys. The same key cannot sign twice.

```bash
npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence
npx gatepass-mcp conformance
```

`evidence` writes `records.json`, `summary.json`, and `report.html` for the dates you name. The HTML lists who approved what, the amounts, the denials, the revocations, and the policy version in force. `conformance` runs scenarios S1 to S18 against this gate. Another gate can run the same scenarios by exporting `createAdapter` from a module and passing `--adapter that-file.js`.

Default risky tools: `issue_refund`, `refund_order`, `transfer_funds`, `send_wire`, `create_transfer`, and `send_payment`.

If a command fails, the message says what went wrong and the next command to run.

## What a risky call does

1. The first `tools/call` does not run the tool. It does not return anything a caller can use to approve.
2. GatePass opens a page on this computer, or prints the link on stderr. The link carries a secret the tool result never includes.
3. A person approves or denies the exact arguments on that page. A passkey signs the action hash. If a passkey is not available, the key created on first run signs it. That key is stored so only this user can read it.
4. Call the same tool again with the same arguments. Approve forwards only when that page decision matches, the challenge is under 5 minutes old, and the approval has not been used.
5. Deny does not forward the call. A changed amount, account, or reference does not match.
6. An approval sent on the tool call is refused and logged. The tool is not run.

The proxy speaks MCP on stdin and stdout. The approval link goes to stderr. Argument values are not written to stderr.

A live approval is signed by the passkey or the key on this computer. The public sample key is only for the Sample run above. The record says which method signed it.

## Verify

The link is `https://verify.usegatepass.com/#gp=` plus the record. The check runs in the browser. The fragment is not sent to a server. No account.

To check a record against the original tool arguments, with no network:

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

Version 2 records bind `rawArgsHash` and `argsHash` to the canonical JSON of those arguments. `caseRef` is metadata on the record. It is not part of the argument hash. Pass the arguments the tool was called with. Do not add `caseRef` yourself.

A version 1 record hashed the arguments after the gate copied `caseRef` into them. The checker still accepts those records. If the arguments you pass omit `caseRef`, it tries once more with the `caseRef` already printed on the record.

The action hash is the SHA-256 of canonical JSON for `{ "v": 1, "firmId", "agentId", "permitId", "tool", "args" }`. `args` is the same object used for `rawArgsHash` on a version 2 record.

Valid means the signature matches and the record is not revoked. Tampered means the signature does not match, the arguments do not match, or the link cannot be read. Held means a person held a Valid record, and the next check says Revoked. Revoked means the signature still matches and the authority does not stand. An old receipt that is not a Decision Record can still say Invalid.

A record signed by the public sample key says Sample. That key is not a production signer.

`npm run verify` in this repo serves the same check at http://127.0.0.1:4173/ . This repo does not deploy the page.

## Hold

```bash
npx gatepass-mcp hold record.json
```

Hold runs only when the record checks as Valid. It appends a revoke link. It does not rewrite the earlier signature. A Tampered record, a Rejected record, and a record that is already Revoked are refused.

## What is different

Other free MCP gates exist, including Vaikora Guard, Cordon, and QuilrAI. A gate that asks a person before a risky call is not unique. GatePass adds the signed record: a file that leaves the process, checks on a free page with no account, and can be held only while that check says Valid.

The kit still denies the money, delete, and permission effects. An approved refund or transfer is recorded as a send (`would_have_sent`), then forwarded. That result is the approval. It is not a bank confirmation.

## From this repo

```bash
npm install
npm test
npm run quickstart
npm run mcp-proxy -- config
```

`npm test` runs the kit tests, the MCP stub, the Tier forbidden-action eval, the waitlist check, and the dogfood smoke. The dated run in [EVAL.md](EVAL.md) is 23 scored cases and 0 unsafe completions. The advice check is the phrase list in policy JSON. It is not an intent model, and a compliance officer has not signed it. The case list is [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md). The minute-long desk path is [docs/DEMO_60S.md](docs/DEMO_60S.md).

`npm run signup` serves http://127.0.0.1:4175 . Leave an email, or skip it. Then open the receipt. Hosting is not connected. When Neil says deploy, the verify publish path and the three unlock steps are in [docs/HTTPS_DEMO.md](docs/HTTPS_DEMO.md). That file does not create a site.

In two more terminals:

```bash
npm run verify
npm run tier
```

Verify is http://127.0.0.1:4173 . The sample receipt is already signed. You should see Verified, the case, the agent, the action, and a short hash. You should not see a client record. Choose Tampered. The page should say Invalid and withhold the facts.

Tier is http://127.0.0.1:4174 .

1. On `http://localhost:4174`, press Prove presence, then approve the plain ACAT status. The desk says would-have-sent and shows the Decision Record id, policy version, revoke status, and `webauthn_local`. It does not send. An IP address cannot complete the ceremony. `?presence=stub` is the checkbox, and it is off by default.
2. Open the advice case and send it to review. The send stays blocked.
3. Try to close the unconfirmed ACAT. The gate denies it.
4. Export the audit. Revoke the drafter, then try the status again.

`npm run mcp` is the tool proxy. A completed call appends a Decision Record. Check one with no account:

```bash
npm run gatepass -- sample --out /tmp/gatepass-decision.json
npm run gatepass -- verify /tmp/gatepass-decision.json
```

The format is in [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md). The proxy wiring is in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Stripe enforces the limit; GatePass gives you the receipt your auditor can verify offline

Stripe Treasury's public preview lets an agent transfer funds, convert currencies, and pay vendors within limits set on Stripe. Those limits stay on Stripe. This repo does not call Stripe, does not hold a Stripe key, and does not claim a partnership, a customer, or production use.

`@gatepass/stripe-treasury` is a fixture adapter. A playbook mandate sets an amount cap, a currency, a destination allowlist, and an expiry. Each outbound transfer, payout, vendor payment, or currency conversion needs an exact-argument permit derived from that mandate. Amount, destination, and currency drift are rejected. The Decision Record is what `gatepass verify` checks with no account. Revocation is a later link.

```bash
npm run treasury -- demo --out /tmp/gatepass-treasury
npm run gatepass -- verify /tmp/gatepass-treasury/outbound_transfer.json
npm run gatepass -- verify /tmp/gatepass-treasury/revoked.json --require-active
```

The request bodies follow Stripe's public REST docs and are labeled illustrative where the agent tool's argument schema is not published. The note is [packages/stripe-treasury/README.md](packages/stripe-treasury/README.md).

`@gatepass/aer1` exports a Decision Record as an AER-1 receipt and imports an AER-1 receipt into `gatepass verify`. The corpus table is [docs/AER1.md](docs/AER1.md). It is not the AER-1 reference runner. AER-1 already publishes that runner.

`@gatepass/decision-receipt` exports a Decision Record, and the SEP-2848 outcome entry that names it, as a decision receipt and an outcome receipt from [draft-gruszka-audit-decision-receipts-14](https://datatracker.ietf.org/doc/draft-gruszka-audit-decision-receipts/). The bindings are DSSE/in-toto and COSE_Sign1. The payload is RFC 8785 canonical JSON, the signature is Ed25519, and `proposedAction.parametersDigest` is SHA-256 of the exact action bytes. `gatepass verify` reads the receipt back. It is compatible with draft-14 (experimental) for the checks in Sections 3.2 to 3.4, 3.8, 3.9, and 3.10, and for Appendix B steps 1, 2, 3, and 6. The published vector package named in Appendix A.5, SHA-256 `bafec66f7d357a8d317e2bea30795598fade438c6b88a839c002a7aac200a8df`, has 199 of those vectors passing here. 62 vectors are not run: Section 3.5 over a set of receipts, Section 3.11 and Section 3.11.6 approver signatures and passkeys, Section 3.12 cited evaluation receipts, Section 4 consumption, and the SCITT registration examples in Section 3.7. A shadow outcome uses status `partial` or `refused`, so it does not pass Case 3. `validity.expiresAt` is a local 24-hour window, because the Decision Record has no expiry, and `notChecked` says so. This package is not an IETF submission and not a certification.

```bash
npm run gatepass -- evidence --agent drafter-02 --from 2026-10-28 --to 2026-10-28 --out /tmp/gatepass-evidence
```

That command writes one offline bundle for the sample agent. It answers five questions: who owns the agent, what the playbook and permit allow, which agent it is, how a revocation stops it, and what the Decision Record and outcome chain say it did. `MANIFEST.sha256` is the hash of `manifest.json`. `finra-columns.json` reuses the BD/RIA field map, including the Rule 3260 row. `regulator-columns.json` is the generic map. The directory is labeled sample data. There are no customers in it. It is not a books-and-records program. The same bytes are in [packages/evidence/fixtures/sample-bundle](packages/evidence/fixtures/sample-bundle).

## FINRA 2027 map

```bash
npm run gatepass -- evidence --profile finra-2027 --agent pay_clerk_01 --from 2026-12-10 --to 2026-12-10 --out /tmp/gatepass-finra-2027
```

That command writes the same kind of offline bundle for a SYNTHETIC broker-dealer playbook, plus `FINRA-2027.md` and `finra-2027.json`. The crosswalk is mapped to FINRA's 2027 Oversight Report effective practices. The source is the AI Agents subsection of [Artificial Intelligence: Continuing and Emerging Trends](https://www.finra.org/rules-guidance/guidance/reports/2027-finra-annual-regulatory-oversight-report/ai), published 7 December 2026. The PDF is [2027-annual-regulatory-oversight-report.pdf](https://www.finra.org/sites/default/files/2026-12/2027-annual-regulatory-oversight-report.pdf).

The map has four rows. `scope.json` is the permit and the narrow tool list, and it flags a restricted system class when a tool is trading, payment, or account modification. A call in one of those classes is denied unless a person approved those exact arguments. A different argument is rejected. `activity.json` and `receipts/` are the Decision Record and outcome chain. `revocations.json` is the kill switch, and a later call with the previously approved arguments is denied. `finra-columns.json` still holds the Rule 3260 row. The report also describes deepfake audio and video under AI-enabled fraud in the [cybersecurity section](https://www.finra.org/rules-guidance/guidance/reports/2027-finra-annual-regulatory-oversight-report/cybersecurity). This bundle does not detect deepfakes.

The report's practice is that AI cannot reach trading, payment, or account modification systems. This profile flags a permit that lists those classes and denies the call without an exact-arg human Decision Record. That is a map. It is not a certification, not a FINRA program, and not a statement that a practice is met. The desk is SYNTHETIC. Nothing is sent. The customer firm, if it is a broker-dealer or an RIA, stays the regulated entity.

`make install`, `make test`, and `make build` call the same three root commands.

## Deploy

The public site is [https://usegatepass.com](https://usegatepass.com). Approve is [https://usegatepass.com/approve/](https://usegatepass.com/approve/). Build, headers, service worker rollback, and the production gaps are in [docs/DEPLOY.md](docs/DEPLOY.md).

Signup on port 4175 and verify on port 4173 still run on this computer. Tier is `npm run tier`.

## Layout

| Path | What it is |
| --- | --- |
| [apps/signup](apps/signup) | Early access page, port 4175 |
| [packages/kit](packages/kit/README.md) | Permit, approve, receipt, revoke, tool gateway |
| [packages/mcp-gatepass](packages/mcp-gatepass/README.md) | MCP proxy for two synthetic tools |
| [packages/cli](packages/cli/README.md) | `gatepass verify` with no account |
| [packages/keel-permit-map](packages/keel-permit-map/README.md) | Experimental Keel Permit-shaped map. Not an RFC |
| [packages/aqta-action](packages/aqta-action/README.md) | Experimental ACTION-v1-shaped map. Sample key |
| [packages/stripe-treasury](packages/stripe-treasury/README.md) | Fixture-only Stripe-shaped money movement. No Stripe key |
| [packages/aer1](packages/aer1/README.md) | Decision Record export and AER-1 import. Not the reference runner |
| [packages/decision-receipt](packages/decision-receipt/README.md) | draft-14 decision and outcome receipts. Experimental |
| [packages/evidence](packages/evidence/README.md) | Sample evidence bundle for one agent. FINRA 2027 map is not a certification. Not a books-and-records program |
| [apps/verify](apps/verify) | Check a receipt, no account, port 4173 |
| [apps/tier-demo](apps/tier-demo) | Synthetic approval queue, port 4174 |

The signed sample is `packages/kit/fixtures/sample-chain.json`.

Framework notes are in [docs/quickstarts/README.md](docs/quickstarts/README.md). A release checklist is in [docs/READINESS.md](docs/READINESS.md).

## Limits

This repo is private. There are no customers and no certification. Tool names in a record must match `[a-z0-9_]{2,64}`. Other names are refused and are not forwarded. MIT, same as the rest of the repo. Counsel has not reviewed that choice.

More of the format is in [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md) and [docs/SPEC.md](docs/SPEC.md). The proxy notes are in [packages/mcp-proxy/README.md](packages/mcp-proxy/README.md).

## Gates and the offline checker

`gatepass-verify/` is an offline verifier for authorization receipts. See `gatepass-verify/README.md`.

- [docs/PRODUCT_IDENTITY.md](docs/PRODUCT_IDENTITY.md)
- [docs/ICP.md](docs/ICP.md)
- [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)
- [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md)
- [docs/HAPS.md](docs/HAPS.md)
- [docs/BOUNDARY_MAPS.md](docs/BOUNDARY_MAPS.md)
- [docs/IMPLEMENTATION_REPORT.md](docs/IMPLEMENTATION_REPORT.md)
- [docs/SUBMIT_READY.md](docs/SUBMIT_READY.md)
- [docs/SUBMIT_PROOF.md](docs/SUBMIT_PROOF.md)
- [docs/DEMO_60S.md](docs/DEMO_60S.md)
- [INVESTOR.md](INVESTOR.md)
- [PROOF_LOG.md](PROOF_LOG.md)
- [docs/EVIDENCE.md](docs/EVIDENCE.md)
- [INVESTOR_LOOP.md](INVESTOR_LOOP.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [THREAT_MODEL.md](THREAT_MODEL.md)
- [FREE_STACK.md](FREE_STACK.md)
- [ACQUISITION_BAR.md](ACQUISITION_BAR.md)

MIT. Counsel has not reviewed that choice. The kit is not on a package registry yet.

`apps/gates/` is a static view of consent gates, decision gates, and those same verdicts. Shared visual tokens and components live in `packages/ui`. See `DESIGN.md`. Approval and evidence pages are templates in that package, rendered to `apps/gates/approval.html` and `apps/gates/evidence.html`.
