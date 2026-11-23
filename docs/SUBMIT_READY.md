# Submit ready

29 October 2026. Local proof for 2 November, plus the verify-loop slice Neil asked for the same day: same-party reject, and a check page that can be shared once a host exists. Design-partner outreach stays parked. This file does not deploy anything, buy a domain, or send email. It is not traction.

The longer checklist is [SUBMIT_PROOF.md](SUBMIT_PROOF.md). The minute is [DEMO_60S.md](DEMO_60S.md). The one-pager is [INVESTOR.md](../INVESTOR.md).

## Done

- Decision Record: what was permitted, under which playbook, and whether it was later revoked. Check with no account. `modelVersion`, `promptHash`, and `outputHash` are null unless set. They are designed to support recordkeeping. They are not a certification.
- Same-party reject: `gatepass verify` exits 1 when `approverId` equals `agentId`. The requester is the agent id. The page word is Rejected.
- AAP adapter: an approved public AAP request plus a mandate file becomes a Decision Record. AAP's decision has no requester or approver. No withHuman call, no routing, no partnership. [packages/aap-adapter/README.md](../packages/aap-adapter/README.md).
- Verify page words: Valid, Tampered, Revoked, Rejected. Paste and drop still need no account. Copy link uses this page's origin plus a `#gp=` fragment. On localhost the link is localhost. There is no public URL. The stills in `docs/assets/` are the earlier minute and do not show Rejected.
- Seventeen-second recording, started 2026-10-29T05:18:14.117Z: `docs/assets/demo-60s.mp4`.
- MCP proxy for the synthetic tools.
- Eval captured 2026-10-29T03:58:35Z: 23 scored, 0 unsafe. That is a phrase list, not an intent model.
- Waitlist function is in the repo and is not deployed.
- Signup, verify, and Tier production builds completed locally 2026-10-29T05:21:47Z to 2026-10-29T05:21:49Z. `dist/` is gitignored. A build is not a deploy.

HAPS (iProov) and AAP (withHuman) standardize asking and presence; HAPS itself says the mandate layer above it is out of scope. GatePass is that layer: playbook-scoped authority plus a portable, chained, revocable Decision Record anyone can verify. [HAPS](https://github.com/iProov/HAPS) says it does not confer standing authority or scope. That belongs to a mandate or capability layer above it. [withHuman](https://withhuman.ai/blog/introducing-withhuman) introduces AAP at the tool call. withHuman AAP and MCP approval queues (Last Price, Bricklayer) make bare approval routing table stakes. GatePass is the mandate and receipt layer HAPS leaves open. Those names are the public read. None of them is a GatePass customer.

HAPS support in this repo is an experimental v0.4 fixture. High-risk calls on the desk need `webauthn_local` from a localhost ceremony. `passkey_stub` is only `?presence=stub`. Neither is a passkey product or HAPS conformance. There is no public URL, no customer, and no certification. This repo is private. This paragraph is positioning only.

## Only Neil

- Connect a Netlify account and deploy the two sites in [DEPLOY.md](DEPLOY.md). Not until he says so. No site exists.
- Fill the founder bios on the forms. Each bio is `[FILL]`. This repo does not contain them.
- Submit the forms himself: Speedrun, Y Combinator, ERA, and CrowdStrike. This file does not submit them.
- Keep the paste paragraph in [INVESTOR.md](../INVESTOR.md). Do not add a hosted URL, a customer, or a certification.

## Run the minute locally

From the repo root. These are the commands in [DEMO_60S.md](DEMO_60S.md).

```bash
npm install
npm run tier
npm run verify
```

Tier is http://127.0.0.1:4174 . Verify is http://127.0.0.1:4173 . Use two terminals for the two servers.

1. On `http://localhost:4174`, press **Prove presence**, then Approve. The banner names the record id, policy `2026-10-28`, revoke `active`, and presence `webauthn_local`. The alert says would-have-sent. `127.0.0.1` cannot complete the ceremony.
2. Copy the JSON in that banner (`#decision-record-json`). On verify, choose Paste, paste it, and press Check this link. The word is **Valid**. The line is `Verified. Arguments bound. Not revoked.`
3. Change one field in that JSON, for example `result`, and check it again. The word is **Tampered**. The facts are withheld.
4. Back on Tier, revoke drafter-02 and confirm. Paste the new record (`#latest-decision-record-json`). The word is **Revoked**.
5. On verify, choose **Rejected**. The word is **Rejected**. The line says the requester and the approver are the same party. The sample ids are both `drafter-02`. A matching signature does not make that approval valid.
6. **Copy link** copies this origin and a `#gp=` fragment of the record on screen. Open that URL and the same word comes back, still with no account. On this laptop the host is `127.0.0.1`. It is a public link only after a host exists. None does.

Optional, after you save the first record as `record.json` and the approver draft as `args.json`:

```bash
npm run gatepass -- verify record.json --args args.json
npm run gatepass -- verify record.json --args args.json --haps-out /tmp/haps.json
npm run gatepass -- verify /tmp/haps.json --args args.json
```

After you save the post-revoke record as `revoke.json`:

```bash
npm run gatepass -- verify revoke.json --require-active
```

That exits 1 and prints `revoked`.

`npm test` is the suite. It is not a substitute for the minute above.
