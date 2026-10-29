# gatepass verify

Check a decision record, or an older receipt, without an account and without a network call. The demo key is a public fixture.

```bash
node --import tsx packages/cli/src/main.ts sample --out /tmp/gatepass-decision.json
node --import tsx packages/cli/src/main.ts verify /tmp/gatepass-decision.json
```

From the repo root the same commands are `npm run gatepass -- sample --out /tmp/gatepass-decision.json` and `npm run gatepass -- verify /tmp/gatepass-decision.json`.

`verify --args args.json` checks that those arguments hash to the record. A mismatch prints Invalid and withholds the rest.

A revoked record still has a valid signature. The line says `Revoke status revoked`.
