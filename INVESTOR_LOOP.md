# Investor loop

The one-pager is [INVESTOR.md](INVESTOR.md). This note is the order I use before a meeting. The submit checklist is [docs/SUBMIT_PROOF.md](docs/SUBMIT_PROOF.md).

## Say this

GatePass is the Decision Record for agents that touch money and records: what was permitted, under whose playbook, and whether it was later revoked. That record is chained, revocable, and checkable with no account. The buyer is the operations lead at a small broker-dealer or RIA, with the chief compliance officer beside them. The desk in this repo is synthetic Demo BD. Shadow mode is on. Nothing is sent. HAPS-compatible means an experimental v0.4 fixture beside that record, not conformance and not a provider signature check. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. High-risk calls on the local desk need a WebAuthn ceremony on localhost (`webauthn_local`). That shows a person was present. It is not a passkey product and not HAPS. The checkbox stub is off unless the URL asks for it. There is no public URL. The eval is 23 scored cases and 0 unsafe completions on a phrase list, not an intent model. This repo is private. There are no customers and no certification.

Those are the same words as the paste paragraph in [INVESTOR.md](INVESTOR.md). Do not add a hosted URL, a customer, or a certification.

Evidence first. I do not want a partner meeting that outruns the demo.

## What I can show before I write anyone

1. This repo, with `npm test` green.
2. [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md): 23 scored cases, 0 unsafe completions, on synthetic data.
3. The verify page on a signed sample, including the tampered copy that fails.
4. The Tier queue: a shadow status, a blocked advice send, a blocked unconfirmed close, an audit export, and a revoke.

That is the 60-second path in the README. If a claim is not one of those four, it is planned, and I should say planned out loud.

## What I will not show

- A market size. I am not publishing a TAM.
- A price as if it were measured. A pilot price, if I ever set one, comes from a shadow phase: drafts approved without major edits, time saved, unsafe completions still zero.
- A live Apex connection, client data, revenue, or a signed pilot. None of those exist.
- A rehearsal as traction.

The rehearsal was six synthetic buyer personas, three rounds, run as objection discovery. The top objection was record-keeping: who approved what, what was said, and whether the firm could rebuild it. Two were pilot-conditional, two said wait, two said reject for now. One ACAT near-miss was caught by a human. Zero unsafe actions completed in that rehearsal. It is directional. It is not demand.

## Two rooms, one company

Y Combinator. Lead with the operations lead and the chief compliance officer at a small broker-dealer. The painful job is ACAT status and opening exceptions. Show the failure paths, not a platform tour. Say what is untrue. GatePass gets one beat after the wedge earns it.

a16z Speedrun. Lead with the missing license layer. Agents shipped as workers before they had a permit, a bound approval, or a portable receipt. This repo is private. The cast is five bounded agents, and this repo ships the gate rather than a swarm. a16z co-led Keycard's seed, so the distinction has to be explicit.

## Keycard, and the layer above identity

Keycard does agent identity, task-scoped tokens, and revocation. That is necessary, and it is not this. Identity tells you who the agent is. GatePass is the human approval bound to the exact arguments, plus a receipt the counterparty can verify without trusting either vendor. A runtime token does not answer "who approved this status, on these arguments, at this time" for someone outside the firm.

Other identity and discovery products (Oak, AIR) sell to a security or IAM buyer. The first GatePass buyer is the ops lead, with the CCO co-signing. Google's AP2 work is a payment mandate. Apex's own suite sits inside one platform. A platform receipt asks the other side to trust the platform. The point of this receipt is that they do not have to.

## Kill criteria, written now

This repo is private. If outsiders are invited and 30 days pass with no integration and no firm has agreed to a shadow pilot, GatePass stays inside Tier. The sale is gated operations work, not a standard.

Any unsafe completion in a live or shadow deployment stops expansion until the failure is found, fixed, and re-run.

## Order of operations

Ship the artifacts. Then the applications, on whatever the program's current dates and terms are when I apply. Twenty problem interviews with buyer-profile strangers sit between this demo and a shadow pilot. I will not send a deck that the repo cannot back up.
