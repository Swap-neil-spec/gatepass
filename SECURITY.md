# Security

The public pages are at https://usegatepass.com. The signing keys used by the example records on those pages are public fixtures.

## Reporting a problem

Report privately through [GitHub private vulnerability reporting](https://github.com/Swap-neil-spec/gatepass/security/advisories/new). Do not open a public issue for a vulnerability.

Please describe what you saw, the version or commit, and whether a record, a tool call, or the waitlist was involved. Do not include live payment details or a private key.

## What this tree does today

The approval proxy fails closed. A gate error, a bad approval field, an oversized argument, a reused approval, or an expired challenge does not forward the tool call. The sample key is labeled Sample and is rejected when a check is in production mode. The public pages send the header policy in each app's `_headers` file.

`npm audit --audit-level=moderate` is part of CI. A finding that cannot be removed should be written down here with the reason it remains.

CodeQL runs in CI and fails the job if it reports a result.
