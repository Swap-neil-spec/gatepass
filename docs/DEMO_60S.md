# 60 seconds, synthetic desk

Local only. There is no hosted URL. The desk is Demo BD: public demo keys, no client record, nothing sent. There is no customer and no certification.

Show the Decision Record. That is the enduring layer: what was permitted, under which playbook, and whether it was later revoked. HAPS-compatible (experimental) is the optional last command. It writes a v0.4-shaped fixture beside that record. It is not a conformance claim, and it does not check a provider signature.

`passkey_stub` is the checkbox on the desk. It is not WebAuthn. Software can set it. Open `http://127.0.0.1:4174/?presence=webauthn` only if you want this browser to call `navigator.credentials.create`. The record says `webauthn_local` only when that call returns a credential. If the browser has no authenticator, the stub remains. Skip that URL for the default minute. The path to retire the stub is in [HAPS.md](HAPS.md).

The advice eval is a phrase list. It is not an intent model. The dated run is [EVAL.md](../EVAL.md): 23 scored cases, 0 unsafe completions, on that list only.

## Show

```bash
npm install
npm run tier
npm run verify
```

Tier is http://127.0.0.1:4174 . Verify is http://127.0.0.1:4173 .

1. On the first challenge, check **Local presence stub**. Press Approve. The status line names the record id, policy `2026-10-28`, and revoke `active`. The banner is the Decision Record. The alert says would-have-sent. Nothing left the firm.
2. Copy the JSON in that banner (`#decision-record-json`). On verify, choose Paste, paste it, and press Check receipt. The word is **Valid**. The line is `Verified. Arguments bound. Not revoked.`
3. Change one field in that JSON, for example `result`, and check it again. The word is **Tampered**. The facts are withheld.
4. Back on Tier, revoke drafter-02 and confirm. Paste the new record (`#latest-decision-record-json`). The word is **Revoked**.

The built-in Tampered tab is an older receipt sample. It says Invalid. That file is not the Decision Record you just signed.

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
