# Submit ready

29 October 2026. Frozen for a local proof on 2 November. The product surface in this repo is enough for that proof. No new product work until Neil asks for Netlify or asks for more. This file does not deploy anything, and it is not traction.

The longer checklist is [SUBMIT_PROOF.md](SUBMIT_PROOF.md). The minute is [DEMO_60S.md](DEMO_60S.md). The one-pager is [INVESTOR.md](../INVESTOR.md).

## Done

- Decision Record: what was permitted, under which playbook, and whether it was later revoked. Check with no account.
- Verify page words: Valid, Tampered, Revoked. Stills in `docs/assets/`.
- Seventeen-second recording, started 2026-10-29T05:18:14.117Z: `docs/assets/demo-60s.mp4`.
- MCP proxy for the synthetic tools.
- Eval captured 2026-10-29T03:58:35Z: 23 scored, 0 unsafe. That is a phrase list, not an intent model.
- Waitlist function is in the repo and is not deployed.
- Signup, verify, and Tier production builds completed locally 2026-10-29T05:21:47Z to 2026-10-29T05:21:49Z. `dist/` is gitignored. A build is not a deploy.

HAPS (iProov) and AAP (withHuman) standardize asking and presence; HAPS itself says the mandate layer above it is out of scope. GatePass is that layer: playbook-scoped authority plus a portable, chained, revocable Decision Record anyone can verify. [HAPS](https://github.com/iProov/HAPS) says it does not confer standing authority or scope. That belongs to a mandate or capability layer above it. [withHuman](https://withhuman.ai/blog/introducing-withhuman) introduces AAP at the tool call. withHuman AAP and MCP approval queues (Last Price, Bricklayer) make bare approval routing table stakes. GatePass is the mandate and receipt layer HAPS leaves open. Those names are the public read. None of them is a GatePass customer.

HAPS support in this repo is an experimental v0.4 fixture. High-risk calls default to `passkey_stub`, a checkbox software can set. It is not a passkey. There is no public URL, no customer, and no certification. This repo is private. The code freeze still holds. This paragraph is positioning only.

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

1. On the first challenge, check the box labeled **passkey_stub. Checkbox only.** Press Approve. The banner names the record id, policy `2026-10-28`, revoke `active`, and presence `passkey_stub`. The alert says would-have-sent.
2. Copy the JSON in that banner (`#decision-record-json`). On verify, choose Paste, paste it, and press Check receipt. The word is **Valid**. The line is `Verified. Arguments bound. Not revoked.`
3. Change one field in that JSON, for example `result`, and check it again. The word is **Tampered**. The facts are withheld.
4. Back on Tier, revoke drafter-02 and confirm. Paste the new record (`#latest-decision-record-json`). The word is **Revoked**.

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
