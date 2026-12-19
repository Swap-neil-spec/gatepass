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
| `synthetic` | yes | True when the public test key signed it. A fixture key is not a live firm. |

`modelVersion`, `promptHash`, and `outputHash` are designed to support recordkeeping. Null means the value was not on the record. This spec does not say any retention rule is met.

## Version 2 and version 3

`v` may be `1`, `2`, or `3`. A verifier that only implements the version 1 key list rejects the later files, which is correct for that verifier. Version 2 adds `rawArgsHash`, `budgetRef`, `amount`, `currency`, `approvalsRequired`, `signatures`, and `budgetGrant`. Version 3 keeps those and adds `toolDefinitionHash`, `resolvedTargets`, `targetHash`, `mandateRef`, `seq`, and `logId`.

Version 3 is what `gatepass-verify` needs in order to check a resolved path, a tool definition, a mandate, and a witness. The field-by-field contract, including `gatepass.mandate`, `gatepass.checkpoint`, and `gatepass.witness`, is [DECISION_RECORD.md](DECISION_RECORD.md). Path and tool hashing is [SPEC_BINDING.md](SPEC_BINDING.md).

A check the caller asked for, on a record that does not bind that fact, is Tampered. It is not a pass.

## What a verifier says

These words are the check, not fields inside the file.

| Word | When |
| --- | --- |
| Valid | The signature matches, the parties differ, and revoke status is active. |
| Tampered | A byte changed, or the arguments, resolved path, tool definition, mandate, chain, or witness do not match. Facts are withheld. |
| Revoked | The signature matches and `revokeStatus` or `result` is `revoked`. |
| Rejected | `approverId` equals `agentId`. The signature can still match. The approval is not valid. |

A chain is valid when each `prevHash` is the previous `payloadHash`.

The embeddable checker is [packages/verifier](../packages/verifier/README.md), package name `@gatepass/verifier`. The page is already named `@gatepass/verify`. The standalone verifier `gatepass-verify` 0.2.0 is published to npm. The runtime MCP server `gatepass-mcp` is in private early access.

## Composition

This file is the GatePass Decision Record. It is not a pre-execution permit profile. Keel Permit (`draft-munoz-scitt-permit-profile-01`, published 18 July 2026), Aqta ACTION-v1, Microsoft AGT ADR 0030, and Project AIR already define boundary permits or records. Exact-argument binding is in that set. This spec does not claim that slot is empty.

`packages/keel-permit-map` and `packages/aqta-action` are experimental field maps from a verified Decision Record. They are not authorship of the draft, not an RFC, and not a certification. A verifier of this file still uses the checks above. The maps do not replace it. The note is [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md).

## Issue one

Node 20 or newer. Package `gatepass-verify`, version 0.2.0.

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

The second command prints `Verified` and exits 0. Open `npm run verify` and paste the same file. The word is Valid. Change one field and the word is Tampered. There is no hosted signup in this step.
