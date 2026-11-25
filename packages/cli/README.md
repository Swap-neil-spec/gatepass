# gatepass verify

Check a decision record, or an older receipt, without an account and without a network call. The sample key is a public fixture.

Node 20 or newer. Package `gatepass-verify`, version 0.1.0.

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

`--sample` prints a sample Decision Record. Add `--out record.json` to write a file. `verify` checks that file. `--args args.json` checks the original tool arguments. `--require-active` exits non-zero when the record is revoked.

`verify --args args.json` checks that those arguments hash to the record. A mismatch prints Invalid and withholds the rest.

A revoked record still has a valid signature. The line says `Revoke status revoked`.

A record whose `approverId` equals `agentId` prints `Rejected` and `same_party`, and the command exits 1. The requester is the agent id. A matching signature does not make that approval valid.

`modelVersion`, `promptHash`, and `outputHash` may be null. They are designed to support recordkeeping. They are not a certification.
