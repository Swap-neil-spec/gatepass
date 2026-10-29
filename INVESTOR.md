# GatePass

One page. 28 October 2026. Swapnil (Neil) Gaikwad.

## Problem

Agents can send, file, pay, and change records. The firm still cannot show a counterparty who allowed the exact call. A chat approval does not bind the arguments. A vendor dashboard asks the other side to trust the vendor. There is no single revoke when the authority has to end.

Regulated desks keep agents in read-only demos because one action they cannot reconstruct becomes an exam problem, a dispute, or a payment they cannot claw back.

## Wedge

Tier, for small broker-dealers and RIAs. The job is ACAT status and account-opening exceptions. The buyer is the operations lead, with the chief compliance officer beside them.

The demo in this repo is synthetic. Shadow mode is on. Nothing is sent. There is no live Apex connection. Apex has its own suite. The claim is the gate and the record, not a feature inside one clearing platform.

Keystone, contractor cash, is the second proof of the same flow. It is not built here.

## Loop

Every consequential action can carry a receipt. The counterparty opens one link, checks the permit, the approver, and the action, and does not need an account. That check is the moment they can ask for the same proof on the next action. The kit is free so a builder can issue the same kind of receipt. The verify page is useful to people who are not customers yet.

Public receipts show authorization facts. They do not show the client record.

## What an applicant can show today

All of this runs on a laptop. Nothing here is a public URL yet. A free Vercel path is written in [docs/DEPLOY.md](docs/DEPLOY.md). It was not deployed from this environment, because there is no Vercel login here. Do not cite a hosted link until that note has real URLs.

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
| Forbidden-action eval, 23 scored, 0 unsafe | Advice list signed off as an intent model |
| Early access page, local waitlist | A public waitlist or a count of signups |

The eval write-up is [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md). A six-persona rehearsal was objection discovery, not traction. The top objection was record-keeping. I do not call that demand.

## Demo path

1. Open the early access page. Leave an email or skip to the receipt.
2. Verify the sample. It should say Verified.
3. Switch to Tampered. Facts should disappear.
4. On Tier, approve a plain status. It logs would-have-sent.
5. Open the advice case. The send stays blocked.
6. Try the unconfirmed close. It is denied.

## Stack

Local run needs no key and no paid API. Later hosting, still on free tiers if I get there: Groq for a drafter, Neon or Supabase for a registry, Vercel or Cloudflare for the static verify page. See [FREE_STACK.md](FREE_STACK.md). None of those are wired. The eval stays deterministic without a model.

## How I talk about it

Y Combinator: the ops desk and the compliance officer, the failure paths, and what is not true yet. GatePass is the sentence after the wedge earns it.

Speedrun: agents got hands before they got a license. The kit is the open piece. Keycard does identity and runtime auth. GatePass is the human approval bound to the exact arguments, and the receipt a counterparty can check without trusting either vendor.

No price is claimed. No market size is claimed. If the kit is public for 30 days with no outside integration and no shadow pilot, it stays inside Tier and the sale is gated operations work, not a standard. Any unsafe completion stops expansion until it is fixed and re-run.
