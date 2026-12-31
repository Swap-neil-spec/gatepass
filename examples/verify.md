# Verify a sample record

Run the published verifier with no clone, no account, and no network call. Use the copy button on the block below to copy the command.

```bash
npx gatepass-verify --sample
```

Expected output:

```text
fixtures/keel/narrow.json
[1] Valid  keel-permit  22222222-2222-4222-8222-222222222222
    Permit decision allow passed the checks that were supplied.
    pass  fields  permit-v1 required fields are present
    pass  binding_request_hash  request bytes match binding_request_hash
    pass  expiry  expires at 2026-12-31T00:00:00Z
    pass  attenuation  root permit. No parent to compare.
    pass  revocation  no revocation event for this permit or its parents
[2] Valid  keel-permit  33333333-3333-4333-8333-333333333333
    Permit decision allow passed the checks that were supplied.
    pass  fields  permit-v1 required fields are present
    pass  binding_request_hash  request bytes match binding_request_hash
    pass  expiry  expires at 2026-12-31T00:00:00Z
    pass  attenuation  child authority is narrower than the parent under authority-envelope.v0
    pass  revocation  no revocation event for this permit or its parents
2 records, 2 valid
```

The exit code is 0 when every record is Valid. Add `--json` for the machine readable result. To check your own file, see [gatepass-verify](../gatepass-verify/README.md).
