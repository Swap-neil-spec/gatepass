# GatePass

One page. 28 October 2026. Swapnil (Neil) Gaikwad.

## Paste this

GatePass is the Decision Record for agents that touch money and records: what was permitted, under whose playbook, and whether it was later revoked. That record is chained, revocable, and checkable with no account. The buyer is the operations lead at a small broker-dealer or RIA, with the chief compliance officer beside them. The desk in this repo is synthetic Demo BD. Shadow mode is on. Nothing is sent. HAPS-compatible means an experimental v0.4 fixture beside that record, not conformance and not a provider signature check. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. High-risk calls on the local desk need a WebAuthn ceremony on localhost (`webauthn_local`). That shows a person was present. It is not a passkey product and not HAPS. The checkbox stub is off unless the URL asks for it. There is no public URL. The eval is 23 scored cases and 0 unsafe completions on a phrase list, not an intent model. This repo is private. There are no customers and no certification.

That paragraph is the lead for Speedrun and for Y Combinator. The same words are in the README, [INVESTOR_LOOP.md](INVESTOR_LOOP.md), [docs/DEMO_60S.md](docs/DEMO_60S.md), and [packages/kit/README.md](packages/kit/README.md). Do not add a hosted URL, a customer, or a certification when you paste it. What is in the repo, and what I still have to do, is [docs/SUBMIT_PROOF.md](docs/SUBMIT_PROOF.md).

## Problem

Agents can send, file, pay, and change records. The firm still cannot show a counterparty who allowed the exact call. A chat approval does not bind the arguments. A vendor dashboard asks the other side to trust the vendor. There is no single revoke when the authority has to end.

Regulated desks keep agents in read-only demos because one action they cannot reconstruct becomes an exam problem, a dispute, or a payment they cannot claw back.

## Wedge

Tier, for small broker-dealers and RIAs. The job is ACAT status and account-opening exceptions. The buyer is the operations lead, with the chief compliance officer beside them.

The demo in this repo is synthetic. Shadow mode is on. Nothing is sent. There is no live Apex connection. Apex has its own suite. The claim is the gate and the record, not a feature inside one clearing platform.

Exact-argument approval is no longer rare. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. withHuman AAP and MCP approval queues (Last Price, Bricklayer) make bare approval routing table stakes. [HAPS](https://github.com/iProov/HAPS) says it does not confer standing authority or scope. [withHuman](https://withhuman.ai/blog/introducing-withhuman) introduces AAP at the tool call. Keel Permit is [draft-munoz-scitt-permit-profile-01](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-01), published 18 July 2026. It supersedes -00 and adds authorization-lineage vocabulary for attenuation. The Permit stays an evidence artifact. Attenuation and cascade revocation are already specified in [draft-hulea-wimse-agent-mandate-01](https://datatracker.ietf.org/doc/html/draft-hulea-wimse-agent-mandate-01) (1 November 2026) and [draft-nelson-agent-delegation-receipts-11](https://datatracker.ietf.org/doc/html/draft-nelson-agent-delegation-receipts-11) (9 October 2026). [draft-hamr-oauth-agent-delegation-04](https://datatracker.ietf.org/doc/html/draft-hamr-oauth-agent-delegation-04) (15 November 2026) specifies attenuation and defines no revocation. This repo's checker is an experimental independent comparator for those semantics. It does not originate them. Asqav and AER-1 already publish cross-format receipt checks. This repo is not the only verifier of that kind, and it did not invent offline receipts. Aqta ACTION-v1 is a signed ALLOWED or BLOCKED record. Microsoft AGT [ADR 0030](https://microsoft.github.io/agent-governance-toolkit/adr/0030-action-bound-approval-protocol/) binds approval to `action_digest` and fails closed. Project AIR halts a tool until an Auth0 or passkey step-up. The maps in this repo are experimental. They are not authorship of that draft, not an RFC, and not a certification. Those names are the public read. None of them is a GatePass customer, a partner, or a certification. The note is [docs/BOUNDARY_MAPS.md](docs/BOUNDARY_MAPS.md).

HAPS-compatible (experimental) means we can read and write a v0.4-shaped fixture beside that record. It does not mean we verify a HAPS provider, and it does not mean a passkey. High-risk calls on the desk need `webauthn_local`: this browser's `navigator.credentials.create` and `get` on `http://localhost:4174`. An IP address cannot be the relying party. `?presence=stub` is the only checkbox, and it is off by default. The ceremony shows someone was present. The playbook and the Decision Record are what show they were allowed to approve.

Keystone, contractor cash, is the second proof of the same flow. It is not built here.

## Loop

Every consequential action can carry a receipt. The counterparty checks the signed file, sees the permit, the approver, and the action, and does not need an account. That check is the moment they can ask for the same proof on the next action. Copy link on the verify page copies the origin that is serving the page, plus the record. On a laptop that origin is localhost. This repo is private. The verify page is useful before anyone is a customer. There is no hosted link.

A receipt shows authorization facts. It does not show the client record.

## What an applicant can show today

All of this runs on a laptop. Nothing here is a public URL yet. A later Netlify deploy is written in [docs/DEPLOY.md](docs/DEPLOY.md). It is deferred until that account is connected. Do not cite a hosted link until that note has real URLs.

```bash
npm install
npm test
npm run signup
```

Then, in other terminals, `npm run verify` and `npm run tier`.

| Step | Command | Address |
| --- | --- | --- |
| Early access page | `npm run signup` | http://127.0.0.1:4175 |
| Signed receipt, then tamper | `npm run verify` | http://127.0.0.1:4173 |
| Shadow desk | `npm run tier` | http://127.0.0.1:4174 |
| Kit | `npm test -w @gatepass/kit` | [packages/kit/README.md](packages/kit/README.md) |

The signup page stores addresses in a local file that is not committed. There is no hosted list yet.

| Proven in this repo | Not true |
| --- | --- |
| Kit: permit, bound approval, ed25519 receipt, revoke | Live clearing connection |
| Verify page on a signed synthetic receipt, tamper withholds facts | Client data |
| Tier shadow queue: would-have-sent, blocked advice, denied close | Revenue or a signed pilot |
| Forbidden-action eval, 23 scored, 0 unsafe. The advice check is a phrase list | Advice list signed off as an intent model |
| Decision Record: argument hash, playbook, revoke, chain. Check with no account | A hosted approval service as the product |
| Verify rejects a record whose requester (`agentId`) and approver are the same id | A separate human requester field, a customer, or a hosted URL |
| `modelVersion`, `promptHash`, and `outputHash`, null when not set. Designed to support recordkeeping | Compliance with FINRA, SEC, or any retention rule |
| An approved AAP request plus a mandate file becomes a Decision Record. AAP's public decision has no requester or approver | A withHuman client, approval routing, or a partnership |
| Experimental map to draft-munoz-scitt-permit-profile-01. A playbook mandate is the parent authority. A single-use exact-arg permit is the child. The local playbook comparator reports attenuation when the child is equal or narrower, and a revoked immediate parent is not attenuated. An experimental independent comparator also evaluates that chain under draft-hulea-wimse-agent-mandate-01, draft-nelson-agent-delegation-receipts-11, and draft-hamr-oauth-agent-delegation-04 semantics. Those drafts already specify attenuation. Nelson and hulea specify cascade revocation. Hamr-04 Section 17 defines no revocation. Optional closure copies the same hash. No COSE and no SCITT registration | Authorship of those drafts, an RFC, or a claim that attenuation, cascade revocation, or offline receipts originated here, or that this is the only cross-format verifier |
| Experimental map of an approved or blocked Decision Record onto an ACTION-v1-shaped record. Sample key. Three cited public vectors verify only when the caller pins the published vector key | An Aqta partnership, Aqta's production key, or ACTION-v1 conformance |
| HAPS v0.4 fixture read and write, tests passing, experimental | HAPS conformance or a provider signature check |
| High-risk desk approval needs a localhost WebAuthn create and get. The record says `webauthn_local` | A passkey product, HAPS conformance, or a check of the authenticator signature inside the kit |
| Early access page, local waitlist | A public waitlist, a signup count, or a public URL |

The eval write-up is [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md). A rehearsal with six synthetic buyers was objection discovery, not traction. The top objection was record-keeping. I do not call that demand.

The 60-second script is [docs/DEMO_60S.md](docs/DEMO_60S.md). Synthetic desk only.

## Demo path

1. Open the early access page. Leave an email or skip to the receipt.
2. Verify the sample. It should say Verified.
3. Switch to Tampered. Facts should disappear.
4. On Tier, approve a plain status. It logs would-have-sent.
5. Open the advice case. The send stays blocked.
6. Try the unconfirmed close. It is denied.

## Stack

Local run needs no key and no paid API. Later hosting, still on free tiers if I get there: Groq for a drafter, Neon or Supabase for a registry, Netlify for the static pages. See [FREE_STACK.md](FREE_STACK.md). None of those are wired. The eval stays deterministic without a model.

## How I talk about it

Use the paste paragraph above in both rooms. Then the local minute in [docs/DEMO_60S.md](docs/DEMO_60S.md).

Y Combinator: the ops desk and the compliance officer, the failure paths, and what is not true yet. GatePass is the sentence after the wedge earns it.

Speedrun: agents got hands before they got a license. This repo is private. Keycard does identity and runtime auth. GatePass is the human approval bound to the exact arguments, and the receipt a counterparty can check without trusting either vendor.

No price is claimed. No market size is claimed. If outsiders are invited and 30 days pass with no integration and no shadow pilot, the sale stays gated operations work, not a standard. Any unsafe completion stops expansion until it is fixed and re-run.
