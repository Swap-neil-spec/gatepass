# Self-serve gate

Node 20 or newer. Package `gatepass-verify`, version 0.1.0. These commands are the whole path to a verified Decision Record. No account. No host. Nothing is sent.

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

`--sample` prints a sample Decision Record. Add `--out record.json` to write a file. `verify` checks that file. `--args args.json` checks the original tool arguments. `--require-active` exits non-zero when the record is revoked.

`verify` prints `Verified` and exits 0. That is the gate.

## Checklist

- [ ] Node 20 or newer is installed. Package `gatepass-verify`, version 0.1.0.
- [ ] `npx gatepass-verify --sample --out record.json` wrote a file.
- [ ] `npx gatepass-verify verify record.json --args args.json` printed `Verified`.
- [ ] `npm run verify`, then Paste that file, then Check this link. The word is Valid.
- [ ] Change one field, for example `result`, and check again. The word is Tampered.
- [ ] Optional. The format is [SPEC.md](SPEC.md), experimental v0.1. It is not an IETF standard.
- [ ] Optional. `npx gatepass-verify verify record.json --args args.json` prints `Verified`. Package `gatepass-verify`, version 0.1.0. It is not published to npm.

The page link **Issue your own Decision Record in 60s** opens the spec, which has the same commands. It is not a hosted signup.

After a desk approval, **Request an approval from someone** copies a link that opens the next challenge on this computer. The note is [VIRAL_LOOP.md](VIRAL_LOOP.md). It does not send mail.

## Topics

GitHub stores topics on the repository, not in a file. This change does not set them. If the repo is made public, the intended topics are:

`gatepass`, `decision-record`, `mcp`, `human-in-the-loop`, `agent-governance`, `ed25519`, `webauthn`
