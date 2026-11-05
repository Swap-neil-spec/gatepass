# Decision Record, experimental v0.1

29 October 2026. This text describes the file. It is not an IETF standard, not a certification, and not a claim that any regulator has adopted it. The status is experimental. A later version may add fields. A verifier that follows v0.1 rejects a file with extra or missing keys.

GatePass is one implementation. Another program can sign and check the same file. People who maintain AAP, or an agent framework, are welcome to review this text and say what does not fit. A short note is enough.

## File

`kind` is `gatepass.decision`. `v` is `1`. `alg` is `ed25519`. The signature is over the canonical JSON of every field except `payloadHash` and `signature`. Canonical form sorts object keys and omits undefined. `payloadHash` is `sha256:` plus 64 hex characters of that canonical text. A changed byte fails the signature. The verifier then withholds the facts.

The requester is `agentId`. The approver is `approverId`. There is no second requester field.

| Field | Required | Meaning |
| --- | --- | --- |
| `argsHash` | yes | SHA-256 of the canonical arguments. |
| `actionHash` | yes | SHA-256 of firm, agent, permit, tool, and those arguments. |
| `agentId` | yes | The party that asked. |
| `approverId`, `approverLabel` | yes, nullable | The party that approved. Null when the call stood on policy. |
| `policyId`, `policyVersion` | yes | The policy that was in force. `policyVersion` is `YYYY-MM-DD`. |
| `playbookId`, `playbookVersion` | yes | The playbook on the agent. `playbookVersion` is `YYYY-MM-DD`. |
| `namespaceId`, `profileId` | yes | The desk and the standing profile. |
| `revokeStatus` | yes | `active` or `revoked`. A later record says revoked. The earlier signature stays. |
| `prevHash` | yes, nullable | Payload hash of the previous record, or null for the first. |
| `result` | yes | `recorded`, `would_have_sent`, `would_have_closed`, `denied`, `escalated`, `revoked`, or `executed`. |
| `presence` | yes | `software`, `passkey_stub`, `webauthn_local`, or `unspecified`. `webauthn_local` means a browser ceremony on localhost returned a credential. It is not a passkey product. `passkey_stub` is a checkbox and is not the default. |
| `modelVersion` | yes, nullable | Model version, or null when it was not recorded. |
| `promptHash`, `outputHash` | yes, nullable | SHA-256 of a prompt or an output, or null. The words are not stored. |
| `synthetic` | yes | True when the public sample key signed it. A sample key is not a live firm. |

`modelVersion`, `promptHash`, and `outputHash` are designed to support recordkeeping. Null means the value was not on the record. This spec does not say any retention rule is met.

## What a verifier says

These words are the check, not fields inside the file.

| Word | When |
| --- | --- |
| Valid | The signature matches, the parties differ, and revoke status is active. |
| Tampered | A byte changed, or the arguments do not hash to `argsHash`. Facts are withheld. |
| Revoked | The signature matches and `revokeStatus` or `result` is `revoked`. |
| Rejected | `approverId` equals `agentId`. The signature can still match. The approval is not valid. |

A chain is valid when each `prevHash` is the previous `payloadHash`.

The embeddable checker is [packages/verifier](../packages/verifier/README.md), package name `@gatepass/verifier`. The page is already named `@gatepass/verify`. Neither package is published to npm.

## Composition

This file is the GatePass Decision Record. It is not a pre-execution permit profile. Keel Permit (`draft-munoz-scitt-permit-profile-00`, expires 15 November 2026), Aqta ACTION-v1, Microsoft AGT ADR 0030, and Project AIR already define boundary permits or records. Exact-argument binding is in that set. This spec does not claim that slot is empty.

`packages/keel-permit-map` and `packages/aqta-action` are experimental field maps from a verified Decision Record. They are not authorship of the draft, not an RFC, and not a certification. A verifier of this file still uses the checks above. The maps do not replace it. The note is [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md).

## Issue one

From a checkout of this repo, with Node 20:

```bash
npm install
npm run gatepass -- sample --out /tmp/gatepass-decision.json
npm run gatepass -- verify /tmp/gatepass-decision.json
```

The second command prints `Verified` and exits 0. Open `npm run verify` and paste the same file. The word is Valid. Change one field and the word is Tampered. There is no hosted signup in this step.
