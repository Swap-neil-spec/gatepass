# GatePass

GatePass is the Decision Record for agents that touch money and records: what was permitted, under whose playbook, and whether it was later revoked. That record is chained, revocable, and checkable with no account. The buyer is the operations lead at a small broker-dealer or RIA, with the chief compliance officer beside them. The desk in this repo is synthetic Demo BD. Shadow mode is on. Nothing is sent. HAPS-compatible means an experimental v0.4 fixture beside that record, not conformance and not a provider signature check. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. High-risk calls on the local desk need a WebAuthn ceremony on localhost (`webauthn_local`). That shows a person was present. It is not a passkey product and not HAPS. The checkbox stub is off unless the URL asks for it. There is no public URL. The eval is 23 scored cases and 0 unsafe completions on a phrase list, not an intent model. This repo is private. There are no customers and no certification.

Those are the same words as [INVESTOR.md](INVESTOR.md). Do not add a hosted URL, a customer, or a certification.

Local proof for 2 November: [docs/SUBMIT_READY.md](docs/SUBMIT_READY.md). The checklist is [docs/SUBMIT_PROOF.md](docs/SUBMIT_PROOF.md). The minute is [docs/DEMO_60S.md](docs/DEMO_60S.md). The one-pager is [INVESTOR.md](INVESTOR.md). A stranger's path to a verified file is [docs/QUICKSTART.md](docs/QUICKSTART.md). The file format is [docs/SPEC.md](docs/SPEC.md), experimental v0.1, not an IETF standard.

Permit what an agent may do. Approve the exact action. Issue a signed receipt a counterparty can check without trusting the vendor. Revoke the authority in one act.

HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. The HAPS copy is an experimental v0.4 fixture, not conformance. The Keel and Aqta packages are experimental maps, not an RFC and not a certification. Asqav and AER-1 already publish cross-format receipt checks. GatePass is not the first or the only verifier of that kind, and it did not invent attenuation, cascade revocation, or offline receipts. See [docs/HAPS.md](docs/HAPS.md), [docs/BOUNDARY_MAPS.md](docs/BOUNDARY_MAPS.md), [docs/IMPLEMENTATION_REPORT.md](docs/IMPLEMENTATION_REPORT.md), and [docs/DEMO_60S.md](docs/DEMO_60S.md). Sources: [HAPS](https://github.com/iProov/HAPS), [withHuman](https://withhuman.ai/blog/introducing-withhuman), [draft-munoz-scitt-permit-profile-01](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-01), [ACTION-v1](https://github.com/Aqta-ai/attestation-spec/blob/main/spec/ACTION-v1.md).

I am Swapnil (Neil) Gaikwad. Two wedges hit the same wall. Tier is the lead: ACAT status and account-opening exceptions for small broker-dealers and RIAs. Keystone is the same flow on contractor cash, and it is not in this repo. GatePass is the layer under both.

```mermaid
flowchart LR
  permit[Permit] --> approve[Approve]
  approve --> receipt[Signed receipt]
  receipt --> revoke[Revoke]
```

Day one is 28 October 2026. The kit, the verify page, and the synthetic Tier queue are in this repo. There is no live Apex connection, no client data, no revenue, and no signed pilot. The firm using it stays the regulated entity.

## 60-second path

```bash
npm install
npm test
npm run signup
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

## Deploy (free)

There is no public URL. Hosting is deferred until a Netlify account is connected. The two sites, signup and verify, are described in [docs/DEPLOY.md](docs/DEPLOY.md). Nothing has been deployed.

Until that exists, the pages to show are still local: signup on port 4175, verify on port 4173, Tier with `npm run tier`.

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

## Limits

Built means it runs here. Demo means synthetic data only. Planned means it is not in this repo.

The hosted registry, firm-held keys, and any live clearing link are planned. The advice check is a phrase list in policy JSON, retested on the scored set. It is not an intent model a compliance officer has signed. `webauthn_local` is a localhost browser ceremony, not a passkey product. The kit does not check the authenticator signature. There is no hosted URL, no customer, and no certification. The hash chain is an integrity aid, not a books-and-records program. The Decision Record is the enduring layer: what was permitted, under which playbook, and whether it was later revoked.

The name GatePass is also used by visitor products. I have not claimed a trademark clearance.

## More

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
