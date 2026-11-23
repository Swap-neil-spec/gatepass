# Self-serve gate

Node 20 is the only setup. These commands are the whole path from a checkout to a verified Decision Record. No account. No host. Nothing is sent.

```bash
npm install
npm run gatepass -- sample --out /tmp/gatepass-decision.json
npm run gatepass -- verify /tmp/gatepass-decision.json
```

`verify` prints `Verified` and exits 0. That is the gate.

## Checklist

- [ ] `npm install` finished on Node 20.
- [ ] `npm run gatepass -- sample --out /tmp/gatepass-decision.json` wrote a file.
- [ ] `npm run gatepass -- verify /tmp/gatepass-decision.json` printed `Verified`.
- [ ] `npm run verify`, then Paste that file, then Check this link. The word is Valid.
- [ ] Change one field, for example `result`, and check again. The word is Tampered.
- [ ] Optional. The format is [SPEC.md](SPEC.md), experimental v0.1. It is not an IETF standard.
- [ ] Optional. `npm run verifier -- /tmp/gatepass-decision.json` prints `Valid`. That command is the embeddable checker, `@gatepass/verifier`. It is not published to npm.

The page link **Issue your own Decision Record in 60s** opens the spec, which has the same commands. It is not a hosted signup.

After a desk approval, **Request an approval from someone** copies a link that opens the next challenge on this computer. The note is [VIRAL_LOOP.md](VIRAL_LOOP.md). It does not send mail.

## Topics

GitHub stores topics on the repository, not in a file. This change does not set them. If the repo is made public, the intended topics are:

`gatepass`, `decision-record`, `mcp`, `human-in-the-loop`, `agent-governance`, `ed25519`, `webauthn`
