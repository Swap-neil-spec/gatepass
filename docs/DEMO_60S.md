# 60 seconds, synthetic desk

## Say this

GatePass is the Decision Record for agents that touch money and records: what was permitted, under whose playbook, and whether it was later revoked. That record is chained, revocable, and checkable with no account. The buyer is the operations lead at a small broker-dealer or RIA, with the chief compliance officer beside them. The desk in this repo is synthetic Demo BD. Shadow mode is on. Nothing is sent. HAPS-compatible means an experimental v0.4 fixture beside that record, not conformance and not a provider signature check. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. High-risk calls on the local desk need a WebAuthn ceremony on localhost (`webauthn_local`). That shows a person was present. It is not a passkey product and not HAPS. The checkbox stub is off unless the URL asks for it. There is no public URL. The eval is 23 scored cases and 0 unsafe completions on a phrase list, not an intent model. This repo is private. There are no customers and no certification.

Those are the same words as [INVESTOR.md](../INVESTOR.md). Do not add a hosted URL, a customer, or a certification.

Local only. There is no hosted URL. The desk is Demo BD: public demo keys, no client record, nothing sent. There is no customer and no certification.

Show the Decision Record. That is the enduring layer: what was permitted, under which playbook, and whether it was later revoked. HAPS-compatible (experimental) is the optional last command. It writes a v0.4-shaped fixture beside that record. It is not a conformance claim, and it does not check a provider signature.

Open the desk at `http://localhost:4174`. Press **Prove presence**. The browser must return a credential and then sign a fresh challenge. The record says `webauthn_local` only after both. `http://127.0.0.1:4174` cannot complete that call, because an IP address is not a relying party. If the browser has no authenticator, the approve does not record a high-risk call. `http://localhost:4174/?presence=stub` is the old checkbox, labeled demo only. It is not the default. This ceremony is presence. It is not authority, not a passkey product, and not HAPS. The note is [HAPS.md](HAPS.md).

The advice eval is a phrase list. It is not an intent model. The dated run is [EVAL.md](../EVAL.md): 23 scored cases, 0 unsafe completions, on that list only.

## Show

```bash
npm install
npm run tier
npm run verify
```

Tier is http://127.0.0.1:4174 for the desk, and http://localhost:4174 for the presence ceremony. Verify is http://127.0.0.1:4173 . Neither page is hosted. The later Netlify steps for verify are in [HTTPS_DEMO.md](HTTPS_DEMO.md). They wait until Neil says deploy.

1. On the first challenge, press **Prove presence**, then Approve. The card says high risk because `send_status` is high in the playbook. The banner names the record id, policy `2026-10-28`, revoke `active`, and presence `webauthn_local`. The alert says would-have-sent. Nothing left the firm. Approve before the ceremony does not record the call. **Request an approval from someone** copies a localhost link for the next challenge. It does not send mail. The note is [VIRAL_LOOP.md](VIRAL_LOOP.md).
2. Copy the JSON in that banner (`#decision-record-json`). On verify, choose Paste, paste it, and press Check this link. The word is **Valid**. The line is `Verified. Arguments bound. Not revoked.`
3. Change one field in that JSON, for example `result`, and check it again. The word is **Tampered**. The facts are withheld.
4. Back on Tier, revoke drafter-02 and confirm. Paste the new record (`#latest-decision-record-json`). The word is **Revoked**.
5. Choose **Rejected**. The word is **Rejected**. The requester and the approver are both `drafter-02`. The signature matches and the approval is still not valid.
6. Press **Copy link**. The URL is this page's origin plus `#gp=` and the record. On localhost it stays localhost. There is no public URL.

The built-in Tampered tab is an older receipt sample. It says Invalid. That file is not the Decision Record you just signed. Paste and drop still need no account. Drop a `.json` file, or use **Choose a JSON file**.

## Optional CLI

Save the first record as `record.json` and the approver draft (`pre.draft`) as `args.json`.

```bash
npm run gatepass -- verify record.json --args args.json
npm run gatepass -- verify record.json --args args.json --haps-out /tmp/haps.json
npm run gatepass -- verify /tmp/haps.json --args args.json
```

The first line starts with `Verified` and says `Revoke status active`. The HAPS line starts with `Valid` and says `HAPS-compatible (experimental)`. Change one argument and the same command says `Tampered`.

Save the post-revoke record as `revoke.json`:

```bash
npm run gatepass -- verify revoke.json --require-active
```

That exits 1 and prints `revoked`. The signature can still be intact. The authority does not stand.

A record where `approverId` equals `agentId` exits 1 and prints `Rejected` and `same_party`. The Rejected tab is that case. The signature can still match.

An approved AAP request can be turned into the same kind of record. The open decision object has no requester and no approver. Those ids are in the mandate file. This does not call withHuman, and it is not a partnership.

```bash
npm run aap -- record packages/aap-adapter/fixtures/approved-request.json \
  --mandate packages/aap-adapter/fixtures/mandate.json \
  --out /tmp/gatepass-aap.json
npm run gatepass -- verify /tmp/gatepass-aap.json
```

The line starts with `Verified`. The same-party mandate exits 1 and prints `same_party`. The note is [packages/aap-adapter/README.md](../packages/aap-adapter/README.md).

Two experimental maps read a verified Decision Record. They do not call Keel or Aqta. They are not an RFC and not a certification. The note is [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md).

```bash
npm run gatepass -- sample --out /tmp/gatepass-decision.json
npm run keel -- map /tmp/gatepass-decision.json --out /tmp/permit.json --closure /tmp/closure.json
npm run aqta -- map /tmp/gatepass-decision.json --out /tmp/action.json
```

The Keel line says `Not an RFC`. The Aqta line says `Sample key. Not Aqta.`

## Recording

[demo-60s.mp4](assets/demo-60s.mp4) is the same local path, 17 seconds, captured from the browser at 2026-10-29T05:18:14.117Z. It shows the checkbox approve and record `dr_tier_0`, then Valid, then Tampered, then the desk revoke, then Revoked. Synthetic Demo BD. No hosted URL. The localhost ceremony is not in this clip. That shot is still the still below. The clip does not show Rejected or Copy link. Those are on the page after the 29 October verify-loop slice. The stills below are the earlier minute.

## What the pages showed

Captured 2026-10-29T05:14:54.529Z through 2026-10-29T05:15:00.832Z from the local pages. Synthetic Demo BD. No hosted URL.

![Checkbox stub before approve](assets/tier-presence-stub.png)

![Approved status, record dr_tier_0, presence passkey_stub](assets/tier-approve-record.png)

![Verify says Valid](assets/verify-valid.png)

![A changed field says Tampered and withholds the facts](assets/verify-tampered.png)

![The revoke record says Revoked](assets/verify-revoked.png)

![Local ceremony on localhost, labeled webauthn_local](assets/tier-webauthn-local.png)

The last shot is Chrome's virtual authenticator on `localhost`, not a person's device and not a passkey product. The same button on `127.0.0.1` does not complete, because the browser rejects an IP address as the relying party. The checkbox stub remains.
