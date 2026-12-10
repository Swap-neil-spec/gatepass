# @gatepass/verifier

Check a Decision Record. Experimental v0.1, the same file as [docs/SPEC.md](../../docs/SPEC.md). This package is not published to npm. There is no download count.

The verify page is already named `@gatepass/verify`. This library is `@gatepass/verifier` so both can sit in one repo. It does not issue records, and it does not open a network connection.

## Copy this

From the repo root, after `npm install`:

```bash
npm run gatepass -- sample --out /tmp/gatepass-decision.json
node --import tsx --input-type=module -e '
import { readFileSync } from "node:fs";
import { verifyRecord } from "@gatepass/verifier";
const record = JSON.parse(readFileSync("/tmp/gatepass-decision.json", "utf8"));
console.log(verifyRecord(record).status);
'
```

That prints `Valid`.

The same check as a script:

```bash
npm run verifier -- /tmp/gatepass-decision.json
```

Pass `--args args.json` when you have the original arguments. A different object is `Tampered`. A record whose approver id equals the agent id is `Rejected`. A revoked record is `Revoked`. A changed byte is `Tampered`.

Version 3 records also bind `targetHash`, `toolDefinitionHash`, and `mandateRef`. Pass `resolvedTargets`, `tool`, or `mandate` to `verifyRecord` to check them. A record that does not carry the binding you asked for is `Tampered`. Version 1 and version 2 records stay valid. The chain head check is `verifyWitnessedChain` in `@gatepass/kit`. [docs/DECISION_RECORD.md](../../docs/DECISION_RECORD.md) is the field list.

`modelVersion`, `promptHash`, and `outputHash` may be null. They are designed to support recordkeeping. This package is not a certification.
