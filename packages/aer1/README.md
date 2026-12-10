# AER-1 bridge

23 November 2026. This package exports a GatePass Decision Record as an [AER-1](https://datatracker.ietf.org/doc/html/draft-zambo-aer1-26) receipt and checks an AER-1 receipt offline. `gatepass verify` reads that receipt. The corpus run is [docs/AER1.md](../../docs/AER1.md).

AER-1 already publishes the reference runner and the corpus at <https://zambo.dev/aer1/corpus.json> (kit 1.5.7, draft-zambo-aer1-26). This bridge is not that runner, not a certification, and not a claim that GatePass invented portable receipts.

## What an export says

The receipt is schema `0.4`, with `metadata_hash` and `input_hash`. Provenance is `OBSERVED VIA GATEWAY`. The canonical bytes say `execution: not_executed` and `sent_to_stripe: false`. A revoked Decision Record stays a record of the revocation. It is not an AER-1 `reversal`: that member is compensation of an effect, and a GatePass revoke is withdrawal of authority. The export omits `reversal`.

The receipt id is a locally formatted UUID with version nibble 5. It is not an RFC 4122 UUID version 5, and it is not a strict version-4 id. `id_verdict` is `unverified` unless the caller passes the expected id. This package does not resolve `https://zambo.dev/run/`.

`execution_context` is producer-asserted. It is outside `metadata_hash`. A model name, when the Decision Record has one, is recorded there and is not attested by the hash.

## Run

```bash
npm run treasury -- demo --out /tmp/gatepass-treasury
npm run aer1 -- export /tmp/gatepass-treasury/outbound_transfer.json \
  --inputs /tmp/gatepass-treasury/outbound_transfer.args.json \
  --source stripe.treasury.fixture \
  --out /tmp/gatepass-treasury/aer1.json
npm run gatepass -- verify /tmp/gatepass-treasury/aer1.json
```

That verify line reports `id_verdict unverified` unless you pass `--expected-id` with the receipt id. The export command's own check passes the id it just wrote, so its line says `matched`. Those are different checks.

Without `--inputs`, the export binds `caseRef`, `tool`, and `argsHash` instead of the request body.

The corpus fetch is not part of `npm test`:

```bash
npm run aer1-corpus
```

It downloads the pinned index, checks each file sha256 and the evaluated-set digest, and prints pass, skip, and mismatch. Skip is not a pass. A mismatch means this checker disagreed with the corpus expectation.
