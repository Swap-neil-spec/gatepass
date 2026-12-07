# gatepass verify

Check a decision record, or an older receipt, without an account and without a network call. The demo key is a public fixture.

```bash
node --import tsx packages/cli/src/main.ts sample --out /tmp/gatepass-decision.json
node --import tsx packages/cli/src/main.ts verify /tmp/gatepass-decision.json
```

From the repo root the same commands are `npm run gatepass -- sample --out /tmp/gatepass-decision.json` and `npm run gatepass -- verify /tmp/gatepass-decision.json`.

`verify --args args.json` checks that those arguments hash to the record. A mismatch prints Invalid and withholds the rest.

A revoked record still has a valid signature. The line says `Revoke status revoked`.

A record whose `approverId` equals `agentId` prints `Rejected` and `same_party`, and the command exits 1. The requester is the agent id. A matching signature does not make that approval valid.

`modelVersion`, `promptHash`, and `outputHash` may be null. They are designed to support recordkeeping. They are not a certification.

A draft-14 decision receipt, DSSE or COSE_Sign1, verifies on the same command when the file was exported here. The line says `draft-14 (experimental)`. An outcome receipt needs `--decision` and the decision receipt of the same binding. The audit time, when you omit `--t`, is the decision time.

```bash
node --import tsx packages/cli/src/main.ts evidence --agent drafter-02 --from 2026-10-28 --to 2026-10-28 --out /tmp/gatepass-evidence
```

The directory is sample data for Demo BD. It is not a books-and-records program.
