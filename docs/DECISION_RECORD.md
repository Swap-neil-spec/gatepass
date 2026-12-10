# Decision Record

29 October 2026. A Decision Record is the portable file for one gated call. It is signed with ed25519. A counterparty can check it with `gatepass verify` and no account. The versioned description is [SPEC.md](SPEC.md). That file is experimental v0.1. It is not an IETF standard.

GatePass is still permit, approve, signed receipt, revoke. The Decision Record sits on that receipt. It adds the desk namespace, the standing profile, the policy version, the playbook version, the revoke status, and the hash of the previous record.

## Fields

| Field | Meaning |
| --- | --- |
| `argsHash` | SHA-256 of the canonical arguments. A different argument does not match. |
| `actionHash` | SHA-256 of firm, agent, permit, tool, and those arguments. |
| `agentId` | The requester. This is the agent that asked for the call. There is no second requester field. |
| `approverId`, `approverLabel` | The person who approved. Null when the call stood on policy. |
| `policyId`, `policyVersion` | The policy file that was in force. Version is the date in that file. |
| `playbookId`, `playbookVersion` | The playbook seated on the agent. |
| `namespaceId`, `profileId` | The desk and the standing profile. A record from another namespace does not verify as this desk. |
| `revokeStatus` | `active` or `revoked`. A later record can mark the chain revoked. The earlier record is not rewritten. |
| `prevHash` | Payload hash of the previous Decision Record, or null for the first. |
| `receiptId`, `receiptHash` | The signed receipt this record is about. |
| `result` | `recorded`, `would_have_sent`, `would_have_closed`, `denied`, `escalated`, or `revoked`. |
| `synthetic` | True when the demo auditor key signed it. A demo key is not a live firm key. |
| `modelVersion` | The model version the firm recorded, or null. Designed to support recordkeeping. Not a certification. |
| `promptHash`, `outputHash` | SHA-256 of a prompt or an output the firm chose to hash, or null. The words are not stored. Not a retention program. |

`kind` is `gatepass.decision`. Extra fields fail the check. A changed byte fails the signature, and the verifier withholds the facts.

Version 2 adds `rawArgsHash`, `budgetRef`, `amount`, `currency`, `approvalsRequired`, `signatures`, and `budgetGrant`. `argsHash` and `rawArgsHash` are the same value: the SHA-256 of the canonical original arguments. `caseRef` is not part of that object. `signatures` lists every approver. Each signature is over the action hash, the approver id, the decision, and the time. Two signatures with the same key fail the check. `budgetRef` is the payload hash of the budget record that covered the call, or null. `budgetGrant` is set on the record that opened a budget.

Version 1 records remain valid. They have no `rawArgsHash`. Their argument hash includes `caseRef` inside the arguments. The checker accepts the original arguments for a version 1 record by adding the `caseRef` printed on the record when it is missing.

Version 3 keeps every version 2 field and adds the bindings below. The proxy issues version 3. Version 2 records still verify. A verifier that wants to check paths, tool definitions, mandates, and witnesses has to accept version 3. The binding rules are in [SPEC_BINDING.md](SPEC_BINDING.md).

| Field | Meaning |
| --- | --- |
| `toolDefinitionHash` | SHA-256 of canonical `{ name, description, inputSchema }`, or null when the tool was not pinned. `description` is `""` when the server sent none. `inputSchema` is null when the server sent none. |
| `resolvedTargets` | Array of `{ key, input, resolved }`, sorted by `key` then `input`. `resolved` is the absolute path after symlink resolution. |
| `targetHash` | SHA-256 of the canonical `resolvedTargets` array, including the empty array. |
| `mandateRef` | Payload hash of the `gatepass.mandate` that covered the call, or null. |
| `seq` | Position in the log, starting at 1, with no gaps. |
| `logId` | Stable id of that log. The public sample log is `log_sample`. |

`targetHash` must equal the hash of `resolvedTargets` or the record is `schema_invalid`. A caller that supplies targets recomputes `targetHash`. A mismatch is `target_mismatch`, and the verdict is Tampered. A caller that supplies a tool definition recomputes `toolDefinitionHash`. A mismatch is `tool_definition`. If the caller asked for either check and the record does not bind it, the error is `target_unbound` or `tool_unbound`. That is Tampered. A skipped check is not a pass.

On a version 3 chain, `seq` is 1, 2, 3, and so on, every record shares `logId`, and the first `prevHash` is null. A gap is `chain_broken`. Cutting the tail still leaves a contiguous prefix, so the tail is caught by the witness, not by `prevHash` alone.

## Mandate

`kind` is `gatepass.mandate`. `v` is 1. The signature is over the canonical JSON of every field except `payloadHash` and `signature`.

| Field | Meaning |
| --- | --- |
| `tools` | Sorted unique tool names. One to 32. |
| `currency`, `maxAmount` | Both null, or an ISO currency and a major amount `123.45`. |
| `maxCount` | How many covered calls this mandate allows, including the first. |
| `expiresAt` | UTC timestamp. The gate rejects an expiry more than 24 hours out. |
| `argumentLimits` | `{ key, op, value }` with `op` of `eq`, `prefix`, or `max`. |
| `pathPrefixes` | Resolved directory prefixes. A target must equal a prefix or sit inside it. A sibling such as `work-evil` does not match `work`. |
| `toolDefinitionHashes` | `{ tool, hash }` for definitions pinned when the mandate was signed. |
| `approverId`, `approverLabel` | The person who signed. |
| `signer`, `proof` | `ed25519` with `proof` null, or `webauthn` with a passkey assertion. |
| `publicKey`, `signature` | Ed25519 over the mandate body. |

The passkey challenge is the SHA-256 of the canonical terms, which are every field except `signer`, `proof`, `alg`, `publicKey`, `payloadHash`, and `signature`. A decision record's `mandateRef` must equal this file's `payloadHash`. A different file is `mandate_mismatch`.

The page default, when the person does not type a scope, is the tool on the screen, the amount on that call, 5 uses, 15 minutes, and the parent directory of each resolved path. A prefix of `/` is not assumed.

## Checkpoint and witness

`kind` is `gatepass.checkpoint`. `v` is 1. The signature uses a key the agent process does not hold.

| Field | Meaning |
| --- | --- |
| `logId` | Same id as the records. |
| `seq` | Number of records the checkpoint covers. |
| `head` | Payload hash of the latest record. |
| `first` | Payload hash of record 1. |
| `prevCheckpoint` | Payload hash of the previous checkpoint, or null. |
| `at` | UTC time the checkpoint was signed. |

A witness proof is `kind: "gatepass.witness"`, `v: 1`, `witness` of `file`, `git`, `rekor`, or `rfc3161`, and `checkpointHash` equal to the checkpoint's `payloadHash`.

| Witness | `body` | Offline check |
| --- | --- | --- |
| `file` | `{ checkpoint }` the signed checkpoint | The embedded checkpoint verifies and its payload hash matches. |
| `git` | `{ commit, head }` with `commit` 40 hex characters | `head` is the checkpoint payload hash. |
| `rekor` | `{ uuid, hash }` | `hash` is the 64 hex characters of the payload hash, without the `sha256:` prefix. The free log is `https://rekor.sigstore.dev`. |
| `rfc3161` | `{ token }` base64 | The token bytes contain the raw 32-byte SHA-256 of the checkpoint payload. One free authority is `https://freetsa.org/tsr`. |

The chain check fails closed: `truncated` when `seq` does not equal the number of records, `head_mismatch` when the head or the first hash differs, `log_mismatch` when the log id differs, `witness_mismatch` when the proof names another checkpoint, `chain_broken` when `prevHash` or `seq` skips. Use the latest witness proof. An older checkpoint that still verifies only shows that an earlier head once existed.

The witness stores hashes. It does not store arguments.

## Kit

`issueDecisionRecord` signs one record from a receipt that already verifies. `verifyDecisionRecord` checks the signature, then the parties. Pass `args` and a different object returns `args_mismatch`. Pass `namespaceId` and the wrong desk returns `namespace_mismatch`. Pass `requireActive` and a revoked record returns `revoked`.

If `approverId` is present and equal to `agentId`, the requester and the approver are the same party. The signature can still match. `verifyDecisionRecord` returns `same_party`, `ok: false`, and `callable: false`. `gatepass verify` prints `Rejected` and exits 1. A later edit that only changes the approver id breaks the signature, so that file is `Tampered`, not a repaired approval. Standing policy keeps `approverId` null and is not same-party.

`modelVersion`, `promptHash`, and `outputHash` are null unless the issuer set them. They are designed to support recordkeeping. GatePass does not claim those rules are met, and a null field means the value was not on the record. A record that omits the keys fails the schema, the same way any other missing field does.

`verifyDecisionChain` checks that each `prevHash` is the previous payload hash. `revokeDecisionRecord` appends a link with `revokeStatus: "revoked"` and does not delete the prior record.

`readApprovalRequest` accepts a small object with `withHuman: true`, a tool, an agent, and arguments that include `caseRef`. That is an older challenge shape. It is not the Agent Approval Protocol wire contract. The AAP adapter is [packages/aap-adapter/README.md](../packages/aap-adapter/README.md). It reads a public AAP approval and the mandate file, and the gate still issues the Decision Record itself. GatePass does not call withHuman. That is not a partnership.

Two more packages read a record that already verifies. `@gatepass/keel-permit-map` is an experimental map to draft-munoz-scitt-permit-profile-01. `@gatepass/aqta-action` writes an ACTION-v1-shaped record. Both are experimental maps. Neither is an RFC, a certification, or a claim that the pre-execution slot is empty. The note is [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md). `modelVersion`, `promptHash`, and `outputHash` stay designed to support recordkeeping.

`@gatepass/stripe-treasury` issues the same Decision Record for a fixture Stripe-shaped call. `@gatepass/aer1` exports one as an AER-1 receipt. `gatepass verify` reads that receipt. The corpus table is [AER1.md](AER1.md). Neither package calls Stripe, and neither is the AER-1 reference runner.

`@gatepass/decision-receipt` exports the same record, and a SEP-2848 outcome entry, as a draft-14 decision receipt and outcome receipt. The note is [packages/decision-receipt/README.md](../packages/decision-receipt/README.md). `@gatepass/evidence` writes the sample bundle that uses the field map below, including the Rule 3260 row, plus a generic regulator map. The command is `gatepass evidence`. The bundle is sample data. It is not a books-and-records program.

`gatepass evidence --profile finra-2027` writes that map again, plus a one-page summary and a machine crosswalk. The crosswalk is mapped to FINRA's 2027 Oversight Report effective practices for AI agents: narrow permit scope, a restricted system class for trading, payment, and account modification, an exact-arg human Decision Record before a call in that class, the Decision Record and outcome chain as the activity log, and a revocation as shutdown. The source text is the AI Agents subsection of the 7 December 2026 report. The profile is not a certification and not a statement that a practice is met. The sample is SYNTHETIC. The note is [packages/evidence/README.md](../packages/evidence/README.md).

Soft forget hides a log row from active recall. The signed Decision Record stays in the export.

## Retention and supervision, as a map

These rows say which field a reviewer would look at. They are not a certification, not a 17a-4 opinion, not a FINRA 3110 program, and not a FINRA 3260 program.

| Reviewer question | Field | Limit |
| --- | --- | --- |
| What exactly was approved? | `argsHash`, `actionHash` | The words of the draft are not stored. The hash is. |
| Who supervised it? | `approverId`, `approverLabel` | Present only when a person decided. Standing policy has no person. The requester is `agentId`. The same id in both fields does not verify. |
| Which model, and which prompt? | `modelVersion`, `promptHash`, `outputHash` | Designed to support recordkeeping. Null means not recorded. This is not a 17a-4 program. |
| Which procedure was in force? | `policyVersion`, `playbookVersion` | The date in the JSON file. Not a filing. |
| Can the file be silently replaced? | `prevHash`, signature | The chain breaks if a middle record changes. This repo does not provide WORM storage. |
| Was authority withdrawn? | `revokeStatus` | A later link says revoked. The earlier signature remains. |
| How long is it kept? | export of the log, including soft-forgotten rows | Retention is the firm's. The demo keeps the file in memory and in the export. |
| Was this discretionary action authorized in writing before the agent chose the security, the amount, or whether to act? | `approverId`, `approverLabel`, `argsHash`, `actionHash`, `at` | Designed to support recordkeeping. A person is named only when the approver fields are set. The hashes bind the exact arguments. `at` is the record time. The approval on the receipt is earlier than that time. This is not a FINRA 3260 program. The customer's prior written authorization, the member's written acceptance of the account, and the time-and-price exception are not fields on this record. |

SEC Rule 17a-4 is a books-and-records rule for broker-dealers. FINRA Rule 3110 is a supervision rule for member firms. The customer firm, if it is a broker-dealer or an RIA, stays the regulated entity. GatePass does not claim those rules are met.

FINRA Rule 3260(b) says no member or registered representative shall exercise any discretionary power in a customer's account unless the customer has given prior written authorization to a stated individual or individuals and the account has been accepted in writing by the member, in accordance with Rule 3110. Rule 3260(c) says each discretionary order shall be approved promptly in writing. Rule 3260(d)(1) excepts discretion only as to the price at which, or the time when, an order the customer already gave for a definite amount of a specified security shall be executed. That exception lasts until the end of that business day unless the customer signed and dated a contrary indication. An agent that chooses the security, the amount, or whether to trade is outside that exception. The public text is [FINRA Rule 3260](https://www.finra.org/rules-guidance/rulebooks/finra-rules/3260). The row above is designed to support recordkeeping of which action was approved, and by whom. GatePass does not claim the rule is met.

## Check one

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

The verify page at port 4173 has a Decision record tab for the sample, and Paste accepts the same JSON.
