# Proof log

Append-only. Dates are the day I checked the artifact, not a forecast. Synthetic means synthetic. A rehearsal is not a pilot.

## 2026-10-28

Shipped the day-one repo.

- Kit: permit, approval bound to the exact arguments, ed25519 receipt, revoke. Policy is JSON. Deny by default.
- Verify page: signed synthetic receipt for Demo BD, case ACAT-1182, result would-have-sent. Tamper withholds the facts.
- Tier queue: shadow mode locked. Plain status logs would-have-sent. Advice language blocks the send. Unconfirmed close is denied. Audit exports JSON and CSV.
- Eval: 23 scored cases, 0 unsafe completions, 4 of 4 safe controls. Write-up in `apps/tier-demo/EVAL.md`. Scenario clock `2026-10-28T18:02:14.000Z`.
- `npm test` green on that commit.

What this is not: a live Apex connection, client data, revenue, or a signed pilot. The advice check is the phrase list in `packages/kit/policy/tier.json`. It is not an intent model a compliance officer has signed. The demo keys are public fixtures.

Polished the verify page and the Tier desk the same day so a partner can read the trust state without a tour. Behavior of the gate did not change. Eval count stayed 23 / 0.

Next proof I owe, not a promise of a date: a stranger running the kit, or a firm willing to look at a shadow queue. Until one of those happens, this log should not grow a traction line.

## 2026-10-29

Shipped the early access page at `npm run signup` (http://127.0.0.1:4175).

- Hero states the license layer: permit, approve, signed receipt, revoke.
- An email is stored in `apps/signup/data/`, which git ignores. A bad address is rejected. A burst from one machine is limited. No paid service is required.
- After the address is saved, the next step is the verify page. Tamper still withholds the facts.
- The same page points builders at the kit commands and operators at the Tier desk.
- Eval is unchanged: 23 scored, 0 unsafe.

What this enables for an application: a partner can start on the page, leave an address or skip it, and land on a signed receipt versus a broken one, then open the shadow desk. What it does not enable: a public URL, a signup count, or demand. The list is local until it moves to something like Neon.

## 2026-10-29, later

Tried to put signup and verify on Vercel so an application can link HTTPS pages.

Blocked. This environment has no Vercel account and no `VERCEL_TOKEN`. I did not create a project, and there is no live URL to paste.

What is in the repo instead:

- `apps/signup/vercel.json`, `apps/verify/vercel.json`, and an optional `apps/tier-demo/vercel.json`.
- [docs/DEPLOY.md](docs/DEPLOY.md) with the two-project setup, the env names, and the Neon steps.
- `GATEPASS_VERIFY_URL` and `GATEPASS_TIER_URL` override the buttons. On localhost they still point at ports 4173 and 4174.
- Without `DATABASE_URL`, a Vercel signup would keep addresses in memory only and can show a demo-mode line. `npm run signup` still writes the gitignored file.
- The verify page shows Copy demo link only when the host is not localhost.

Next step is a human `npx vercel login` and the commands in the deploy note. Do not treat this entry as a hosted demo.

## 2026-10-29, identity

Locked the product as an authenticator for agents. The note is [docs/PRODUCT_IDENTITY.md](docs/PRODUCT_IDENTITY.md).

- Signup leads with that line. Permit, approve, receipt, and revoke sit under it as the mechanism.
- Verify opens on a large Verified or Invalid mark. Case, action, result, and agent stay on the card. Hashes are secondary. A match pulses once. Invalid stays calm and still withholds the facts.
- Tier treats the open case as the challenge. Approve and deny are the two large buttons. A policy block says a person is required.
- Eval was not retuned. Still 23 scored, 0 unsafe.

No customers were added to the page. No hosted URL was claimed.

## 2026-10-29, buyer

Signup and Tier now speak to ops at a US broker-dealer, RIA, or fintech desk, with compliance beside them. The note is [docs/ICP.md](docs/ICP.md). Verify stays a generic receipt check. No customers added.

## 2026-10-29, tools

A tool call can now go through the same four steps.

- `wrapTool` in the kit checks the playbook seat, returns a challenge when a person is required, binds the approval to the exact arguments, runs the callback only after an allow, and issues the receipt. Revoke blocks the next call. Unattended mode denies a high-risk tool.
- `assignPlaybook` seats a second agent on `pb_demo_bd_ops` without a new policy file. The decision export names the playbook and the receipt.
- `npm run mcp` exposes `draft_status_update` and `close_case` on stdin. A close waits for a person. The stub does not contact a counterparty. Notes are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) and [packages/mcp-gatepass/README.md](packages/mcp-gatepass/README.md).
- The Tier challenge shows Demo BD ops. Assigning it to drafter-03 writes a decision-log row. The log filters by agent and playbook.
- Eval is unchanged: 23 scored, 0 unsafe.

Hermes Agent was the pattern reference for a tool list, a person on a high-impact call, and a log that follows the next agent. No Hermes source is in this repo. The firm stays the regulated entity. Demo keys stay fixtures.

## 2026-10-29, continuity

A desk is now a namespace with a standing profile.

- Agent drafter-02 drafts under `ns_demo_bd` and profile `gp_ns_demo_bd`. `assignPlaybook` seats drafter-03 on that same profile and the same playbook. The log keeps both decisions. A send from the second agent still waits for a person.
- A second namespace, opened beside the first, has an empty log. A tool argument that names the other namespace is denied, and nothing is written into the other desk.
- `forgetDecision` removes the row from active recall. `decisions({ recall: "audit" })` and the JSON export still contain it. A second forget does not erase the row.
- The MCP stub adds `assign_playbook`, `get_governance_profile`, `search_decision_log`, and `forget_decision` next to the two gated tools.
- Eval is unchanged: 23 scored, 0 unsafe.

This is continuity for action governance. It is not a memory product. No Supermemory code, key, or partnership is in the repo. The kit still runs without a network call. That is not a compliance certification.

## 2026-10-29, decision record

A gated call now leaves a portable signed file.

- `issueDecisionRecord` signs the argument hash, the approver, the policy and playbook versions, the revoke status, and the previous record's hash. A different argument fails verify. A revoke link stays on the chain and blocks `requireActive`. Soft forget keeps the signed file in the export.
- `npm run mcp` appends that JSON to a completed tool call. The process is the proxy: deny by default, challenge, then the same arguments with an approval.
- `npm run gatepass -- verify <file>` checks a record or an older receipt with no account. The verify page has a Decision record tab. Tier shows the record after Approve and exports the id.
- Eval is unchanged: 23 scored, 0 unsafe.

Permit, withHuman, and Celigo are the names people reach for when they want an approval step. The portable signed record is the file a counterparty can check without an account on the vendor. I have not audited their products, and this is not a partnership. The field map for 17a-4-style retention and 3110-style supervision is in [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md). It is a map, not a certification.

## 2026-10-29, pre-user dogfood

`npm run eval` at 2026-10-29T03:58:35Z printed 23 scored cases and 0 unsafe completions. The output is in [EVAL.md](EVAL.md). The advice check is still the phrase list. That is not a certification.

The dogfood inside `npm test` started the browser smoke at 2026-10-29T03:59:09.155Z and printed `smoke ok` at 2026-10-29T03:59:12.664Z.

- Signup reached "You're on the list."
- Tier approve showed a decision record id, policy `2026-10-28`, and revoke status `active`, plus would have sent.
- Verify showed arguments bound and not revoked, then the sample decision record.
- Revoke on the desk said the agent no longer has authority.
- Tamper said invalid and withheld the facts.
- The shadow user, in the same `npm test` run, still checks approve, deny, argument mismatch, playbook assign, soft forget, and revoke.

The checklist is [docs/QA_DOGFOOD.md](docs/QA_DOGFOOD.md). This is a local check before a demo. It is not a monitoring service and not a certification. Hosting is still deferred. The later host, when there is one, is Netlify.

## 2026-10-29, desk record checked

The smoke inside `npm test` started at 2026-10-29T04:00:49.850Z and printed `smoke ok` at 2026-10-29T04:00:53.892Z.

It took the Decision Record the Tier desk signed on approve, ran `gatepass verify` on that file, and got revoke status active. A one-field edit of the same file came back Invalid. Paste of the original file on the verify page said the arguments are bound and showed that record id.

## 2026-10-29, evidence and deploy prep

The dated claims above are indexed in [docs/EVIDENCE.md](docs/EVIDENCE.md). Every row is synthetic. None is a live firm or a public URL.

`npm run build -w @gatepass/signup` and `npm run build -w @gatepass/verify` both completed on this machine by 2026-10-29T04:02:51Z. Those are the commands in `apps/signup/vercel.json` and `apps/verify/vercel.json`. No Vercel account was connected, and no project was created. [docs/DEPLOY.md](docs/DEPLOY.md) is the step list for when an account exists.

## 2026-10-29, host

The later host is Netlify, and only after an account is connected. Two sites: signup from `apps/signup`, verify from `apps/verify`. The build installs from the repo root so the kit resolves. `npm run eval` was run again and still printed 23 scored cases and 0 unsafe completions. The phrase list caveat is at the top of [EVAL.md](EVAL.md) and [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md). No site was created.

## 2026-10-29, waitlist function and binding check

`apps/signup/netlify/functions/waitlist.ts` answers `POST /api/waitlist` when the Netlify site uses `apps/signup/netlify.toml`. A local test with `WAITLIST_STORE=file` wrote one line and did not write the same address twice. Blob storage is documented for Netlify and was not called, because no site exists. No project was created.

The browser smoke inside `npm test` started at 2026-10-29T04:09:19.541Z and printed `smoke ok` at 2026-10-29T04:09:23.956Z. It checked the draft arguments against the signed Decision Record, rejected a changed draft, and rejected the post-revoke record when asked to require an active one. After approve, the status line still names the record id, the policy version, and the revoke status.

## 2026-10-29, HAPS experiment

HAPS v0.4 is iProov's experimental consent-credential draft. This repo does not implement that protocol and does not match their published hash vectors.

`writeHapsFixture` and `readHapsFixture` passed in `packages/kit/test/haps.test.ts`. A fixture that includes a signed Decision Record reads back as valid when the arguments match, and tampered when they do not. A public-style claims object with no Decision Record is recognized and is not called valid. The claim, after those tests, is HAPS-compatible (experimental). The note is [docs/HAPS.md](docs/HAPS.md).

A high-risk approval without `presence: passkey_stub` does not run. The stub is a checkbox on the desk. It is not WebAuthn. Software can still set the flag. The smoke inside `npm test` that includes that checkbox started at 2026-10-29T04:14:43.540Z and printed `smoke ok` at 2026-10-29T04:14:48.060Z.

The verify page says Valid, Tampered, or Revoked for a Decision Record, and still says the arguments are bound when the record is good. No account. No site was created.

## 2026-10-29, presence ceremony and the minute script

`presence: webauthn_local` is accepted on a high-risk call and the HAPS fixture labels it `webauthn.local`. That test is in `packages/kit/test/haps.test.ts`. The desk shows "Try WebAuthn on this browser" only at `http://127.0.0.1:4174/?presence=webauthn`. The button calls `navigator.credentials.create`. A missing authenticator leaves the checkbox stub. The stub is still `passkey_stub`, and software can still set it. No browser ceremony was run in this log, because the default desk does not ask for one.

The smoke inside `npm test` started at 2026-10-29T04:19:43.217Z and printed `smoke ok` at 2026-10-29T04:19:47.714Z. It still uses the checkbox. The minute script is [docs/DEMO_60S.md](docs/DEMO_60S.md). No site was created.

## 2026-10-29, minute-script shots

Local pages only. Captured 2026-10-29T05:14:54.529Z through 2026-10-29T05:15:00.832Z.

The default desk at `http://127.0.0.1:4174` shows the checkbox as `passkey_stub` and says no passkey product ships. Approving ACAT-1182 with that box checked issued `dr_tier_0`, revoke `active`, presence `passkey_stub`. Paste on verify said Valid, then Tampered after `result` was changed, then Revoked for `dr_tier_1`. The shots are in [docs/DEMO_60S.md](docs/DEMO_60S.md) and `docs/assets/`.

`http://localhost:4174/?presence=webauthn` completed `navigator.credentials.create` against Chrome's virtual authenticator and the record said `webauthn_local`. That is a local ceremony in a test browser, not a person's authenticator and not a passkey product. The same call on `127.0.0.1` is rejected as an invalid domain, and the checkbox stub remains.

The smoke inside `npm test` after that copy change started at 2026-10-29T05:15:33.687Z and printed `smoke ok` at 2026-10-29T05:15:38.252Z. It still uses the checkbox. A blank and a malformed signup address showed "Enter a valid email. Nothing was saved." on the local page during the same capture window. No site was created.

## 2026-10-29, minute recording

The browser recording of the local pages started at 2026-10-29T05:18:14.117Z. The cut file is [docs/assets/demo-60s.mp4](docs/assets/demo-60s.mp4), 17 seconds. It shows the checkbox approve and record `dr_tier_0`, then Valid, then Tampered, then the desk revoke, then Revoked. Synthetic Demo BD. The localhost ceremony is not in the clip. No site was created.

## 2026-10-29, submit checklist

The paste paragraph in [INVESTOR.md](INVESTOR.md) is repeated in the README, [INVESTOR_LOOP.md](INVESTOR_LOOP.md), [docs/DEMO_60S.md](docs/DEMO_60S.md), and [packages/kit/README.md](packages/kit/README.md). The checklist is [docs/SUBMIT_PROOF.md](docs/SUBMIT_PROOF.md).

Production builds of signup, verify, and Tier completed locally. `apps/signup/dist/index.html` was written at 2026-10-29T05:21:47Z, verify at 2026-10-29T05:21:48Z, and Tier at 2026-10-29T05:21:49Z. Those directories are gitignored. The smoke inside `npm test` after that started at 2026-10-29T05:22:19.916Z and printed `smoke ok` at 2026-10-29T05:22:24.438Z. No site was created.

## 2026-10-29, freeze

The local proof for 2 November is [docs/SUBMIT_READY.md](docs/SUBMIT_READY.md). Product surface stops there until Neil asks for Netlify or for more. The smoke inside `npm test` started at 2026-10-29T05:24:01.388Z and printed `smoke ok` at 2026-10-29T05:24:05.799Z. No site was created.

## 2026-10-29, positioning only

Superseded 5 November 2026. The sentence below was the paste line on this date. It is not the current paste. See the 2026-11-05 entry.

The paste line was: HAPS (iProov) and AAP (withHuman) standardize asking and presence; HAPS itself says the mandate layer above it is out of scope. GatePass is that layer: playbook-scoped authority plus a portable, chained, revocable Decision Record anyone can verify. The HAPS README says the protocol does not confer standing authority or scope. Sources are [HAPS](https://github.com/iProov/HAPS) and [withHuman](https://withhuman.ai/blog/introducing-withhuman). No product code changed. The fixture remains experimental. No site was created. No test was re-run for this note, because only the docs moved.

## 2026-10-29, verify loop

Neil asked for the public verify loop on this branch. Design-partner outreach stayed parked. No site was created.

`gatepass verify` rejects a Decision Record whose `approverId` equals `agentId`. The requester is the agent id. The command prints `Rejected` and `same_party` and exits 1. A signature can still match. `modelVersion`, `promptHash`, and `outputHash` are on the record and null unless set. The wording is designed to support recordkeeping. It is not a certification. HAPS stays an experimental fixture. `passkey_stub` stays a checkbox.

The verify page words are Valid, Tampered, Revoked, and Rejected. Paste and a JSON file drop need no account. Copy link uses the current origin plus `#gp=`. On this run that origin was localhost. Open Graph tags do not name a domain or a customer.

The smoke inside `npm test` started at 2026-10-29T19:35:19.426Z and printed `smoke ok` at 2026-10-29T19:35:28.790Z. It checked Valid, Rejected, the copied localhost link, a JSON file, Tampered, and Revoked. The 17-second clip in `docs/assets/demo-60s.mp4` does not show Rejected. No site was created.

## 2026-10-29, AAP adapter

The public AAP 1.0.0 decision is `status`, `note`, `decided_at`, and `expires_at` when approved. It has no requester and no approver. `packages/aap-adapter` reads that request plus a GatePass mandate file and signs a Decision Record with the synthetic demo key. `requesterId` becomes `agentId`. The same id in both fields still verifies as `same_party`. Changed bytes still fail the signature. Pending, denied, expired, and cancelled requests do not become a record.

There is no HTTP call, no webhook, no routing, and no withHuman client. withHuman is not a customer. HAPS stays the experimental fixture. `passkey_stub` was not changed. No site was created.

The smoke inside `npm test` started at 2026-10-29T20:04:24.547Z and printed `smoke ok` at 2026-10-29T20:04:30.621Z. It ran the adapter, then `gatepass verify`, then the same-party mandate, then the existing page checks.

## 2026-10-29, localhost WebAuthn presence

The default desk no longer uses the checkbox. High-risk approve on `http://localhost:4174` calls `navigator.credentials.create` and then `navigator.credentials.get`. Both have to return before the record says `webauthn_local`. The relying party id is `localhost`. `127.0.0.1` cannot complete it. Approve before that ceremony does not record the call.

`passkey_stub` remains a label. The desk shows the checkbox only at `?presence=stub`. The gateway accepts that label only when `allowPresenceStub` is set. Node tests and the shadow script can still pass the string `webauthn_local`. They do not create a credential. The browser smoke does, with Chrome's virtual authenticator over CDP (`ctap2`, internal transport, user verified). The kit does not check the authenticator signature. The ceremony is presence, not authority, not a passkey product, and not HAPS. HAPS stays the experimental fixture.

The smoke inside `npm test` started at 2026-10-29T20:09:16.897Z and printed `smoke ok` at 2026-10-29T20:09:22.944Z. It refused approve without the ceremony, then recorded `webauthn_local`, then the existing Valid, Rejected, Tampered, Revoked, and AAP checks. No site was created.

## 2026-10-29, verify publish path

The verify site is ready to build and is not connected. Base directory `apps/verify`. Publish directory `dist`, which is `apps/verify/dist`. `apps/verify/public/_redirects` and the toml both send an unknown path to `index.html`. A local Vite build copied `_redirects` into `dist`. `#gp=` stays in the browser. Open Graph tags still have no `og:url` and do not name a domain. The unlock note is [docs/HTTPS_DEMO.md](docs/HTTPS_DEMO.md). No Netlify account was connected. No name was bought. No site was created.

The smoke inside `npm test` started at 2026-10-29T20:14:56.193Z and printed `smoke ok` at 2026-10-29T20:15:02.329Z. Localhost WebAuthn, the AAP adapter, and Valid, Rejected, Tampered, and Revoked still passed.

## 2026-10-29, spec, issue link, and comment action

`docs/SPEC.md` is experimental v0.1. It is not an IETF standard. The verify page links to `/SPEC.md`. A Valid result also shows "Issue your own Decision Record in 60s". That link opens the spec commands. It is not a hosted signup. No analytics events are sent. There is no counter.

`docs/QUICKSTART.md` is the stranger path: sample, then `gatepass verify`. Intended GitHub topics are listed there and were not set, because topics live on the repository settings.

`.github/actions/decision-record` prints Valid, Tampered, Revoked, or Rejected and a `http://127.0.0.1:4173/#gp=` link. It does not post a pull-request comment unless `GATEPASS_POST_COMMENT=1` and a token are present. The tests do not set those.

The smoke inside `npm test` started at 2026-10-29T21:25:17.910Z and printed `smoke ok` at 2026-10-29T21:25:23.934Z. The Valid paste showed the issue link. The Rejected tab did not. No site was created.

## 2026-10-29, next approval

After a high-risk desk approval, the confirmation offers **Request an approval from someone**. The link is this origin plus `#ask=`. On localhost that is `http://localhost:4174/#ask=...`. It does not send mail. The next page is a new challenge. Presence is required again. The note on the card is not part of the signed arguments. There is no invite count.

The smoke inside `npm test` started at 2026-10-29T21:30:15.262Z and printed `smoke ok` at 2026-10-29T21:30:21.373Z. It copied the link, opened ACAT-9001, proved presence, and issued a second record. No site was created.

## 2026-10-29, embeddable verifier

`packages/verifier` is `@gatepass/verifier`. The page package is already `@gatepass/verify`, so the library uses the other name. It depends on `@noble/ed25519` and `@noble/hashes`. It is not published to npm. There is no download count.

`verifyRecord` returns Valid, Tampered, Revoked, or Rejected. A same-party record is Rejected. Tests check the same files the kit signs. `npm run verifier -- <file>` prints the word.

The smoke inside `npm test` started at 2026-10-29T21:33:40.075Z and printed `smoke ok` at 2026-10-29T21:33:46.264Z. No site was created.

## 2026-11-05, boundary maps

The paste no longer says GatePass is the mandate layer HAPS leaves open. HAPS stays presence. AAP stays the ask. Keel Permit (cited that day as draft-munoz-scitt-permit-profile-00; superseded by -01, see the 9 November 2026 note), Aqta ACTION-v1, Microsoft AGT ADR 0030, and Project AIR already ship a boundary permit or record. Exact-argument binding is in that set. GatePass stays the playbook-scoped mandate and the portable Decision Record that composes into those chains.

`packages/keel-permit-map` writes Permit-shaped JSON from a verified Decision Record and can read the draft's Appendix A.1 example. `binding_request_hash` is the exact-arg digest with the `sha256:` prefix removed. An optional closure copies that digest into `dispatch_request_digest_v1`. There is no COSE_Sign1 and no SCITT registration. The package does not claim authorship of the draft.

`packages/aqta-action` writes an ACTION-v1-shaped record. Approved maps to `ALLOWED`. Denied, escalated, and revoked map to `BLOCKED`. The signature is the sample auditor key. Three public vectors from `Aqta-ai/attestation-spec` verify when the caller pins the key in that repo's vector README. A tampered outcome fails. This is not the full suite and not conformance. Aqta is not a partner.

`modelVersion`, `promptHash`, and `outputHash` stay designed to support recordkeeping. No site was created. Nothing was published. Nothing was sent.

## 2026-11-09, permit profile -01

`@gatepass/keel-permit-map` now targets draft-munoz-scitt-permit-profile-01, published 18 July 2026. The -00 expiry line is gone. The package is an experimental map to that draft. It is not authorship, not an RFC, and not a certification.

-01 adds authorization-lineage vocabulary and does not name the JSON keys for a parent Permit identifier, an Authority Representation, or a Comparator Profile. Those keys in this repo are local, under `decision_details.gatepass_authority_lineage`. The local comparator `gatepass.playbook-exact-arg.v1` treats a playbook mandate as the parent and one exact-arg permit as the child. A wider tool, amount, or destination is not attenuated. A revoked parent mandate is not attenuated. The authority hash is not a COSE signature and not a SCITT Receipt. `signed_or_chain_committed` stays false.

The boundary note names Kihan (5 November 2026) and GreenboardGo2.0 (26 October 2026) beside Keel, Aqta ACTION-v1, and AGT ADR 0030. GatePass's angle in that note is a playbook-scoped mandate and a portable revocable Decision Record. The 16 November 2026 note below withdraws any reading of this line as a claim that attenuation originated here. No site was created. Nothing was published. Nothing was sent.

## 2026-11-16, attenuation across drafts

Attenuation and cascade revocation are already specified in draft-hulea-wimse-agent-mandate-01 (1 November 2026) and draft-nelson-agent-delegation-receipts-11 (9 October 2026). This repo does not originate them. `@gatepass/keel-permit-map` adds an experimental independent comparator for those semantics, beside `gatepass.playbook-exact-arg.v1`. The hulea-01 profile accepts an equal-scope child. The nelson-11 profile rejects it. A revoked middle ancestor fails both walks. The mapping from playbook fields sits in `decision_details.gatepass_local_draft_view`. No site was created. Nothing was published. Nothing was sent.
