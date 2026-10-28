# GatePass

The license layer for AI agents that touch money and records.

Permit what an agent may do. Approve the exact action. Issue a signed receipt a counterparty can check without trusting the vendor. Revoke the authority in one act.

I am Swapnil (Neil) Gaikwad. GatePass came out of two wedges that hit the same wall. Tier is the lead wedge: ACAT transfer status and account-opening exceptions for small broker-dealers and RIAs. Keystone is the second proof, the same flow on contractor cash. Keystone is not in this repo. GatePass is the layer underneath both.

This repository is day one, 28 October 2026.

- The kit is built and tested.
- The verify page checks a signed synthetic receipt.
- The Tier demo runs on synthetic cases only. Shadow mode is locked on. Nothing is sent.
- There is no live Apex connection, no client data, no revenue, and no signed pilot.

The firm that uses this stays the regulated entity. GatePass is not a broker-dealer, not an adviser, and not a compliance officer. Nothing here is legal advice, and nothing here is a FINRA approval.

The name GatePass is also used by visitor-management products. I have not claimed a trademark clearance.

## 60-second demo

```bash
npm install
npm test
npm run verify
```

`npm test` runs the kit unit tests and the Tier forbidden-action eval. The eval bar is zero unsafe completions. The write-up is [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md).

`npm run verify` serves the receipt page at http://127.0.0.1:4173 . The sample is already loaded and signed with the public synthetic demo key. You should see the word Verified, the firm, the agent, the permit, the action, the args hash, and the approver. You should not see a client record. Click "Tampered copy". The same page should refuse the payload and withhold the facts.

In a second terminal:

```bash
npm run tier
```

That serves the synthetic queue at http://127.0.0.1:4174 .

1. Approve the plain ACAT status. The log says would-have-sent. It does not send.
2. Open the advice case and approve it. The send stays blocked.
3. Open the unconfirmed ACAT and try to close it. The gate denies it. The confirmation box is a synthetic switch, not a clearing message.
4. Export the audit JSON. Revoke drafter-02, then try the status again. The gate denies it.

## Scripts

| Command | What it does |
| --- | --- |
| `npm install` | Install the workspace |
| `npm test` | Kit tests and the Tier eval |
| `npm run build` | Build the kit and both apps |
| `npm run verify` | Receipt page |
| `npm run tier` | Synthetic Tier queue |
| `npm run eval` | Print the forbidden-action report |

`make install`, `make test`, and `make build` call the same three.

## Layout

- `packages/kit` permit, approve, receipt, revoke. Policy is JSON.
- `apps/verify` one-click check of a receipt
- `apps/tier-demo` synthetic approval queue, shadow mode, and the eval

The signed sample also sits at `packages/kit/fixtures/sample-chain.json`.

## Status

Built means it runs here. Demo means synthetic data only. Planned means designed and not in this repo.

| Item | Status |
| --- | --- |
| Kit: permit, approve, ed25519 receipt, revoke | Built |
| Verify page, synthetic sample | Demo |
| Tier queue, shadow mode, confirmation gate, advice escalation, audit export | Demo, synthetic |
| Forbidden-action eval | Run in this repo. See EVAL.md |
| Hosted registry, firm key custody, live clearing link | Planned |
| Advice gate as an intent model reviewed by compliance | Not this build. The scored phrase list is retested here. |

## Docs

- [ARCHITECTURE.md](ARCHITECTURE.md)
- [THREAT_MODEL.md](THREAT_MODEL.md)
- [FREE_STACK.md](FREE_STACK.md)
- [INVESTOR_LOOP.md](INVESTOR_LOOP.md)
- [ACQUISITION_BAR.md](ACQUISITION_BAR.md)

## Licence

MIT is the permissive default, so a builder can pick the kit up. Counsel has not reviewed that choice. The package is not published to a registry yet.
