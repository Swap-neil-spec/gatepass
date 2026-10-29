# Decision Record

29 October 2026. A Decision Record is the portable file for one gated call. It is signed with ed25519. A counterparty can check it with `gatepass verify` and no account.

GatePass is still permit, approve, signed receipt, revoke. The Decision Record sits on that receipt. It adds the desk namespace, the standing profile, the policy version, the playbook version, the revoke status, and the hash of the previous record.

## Fields

| Field | Meaning |
| --- | --- |
| `argsHash` | SHA-256 of the canonical arguments. A different argument does not match. |
| `actionHash` | SHA-256 of firm, agent, permit, tool, and those arguments. |
| `approverId`, `approverLabel` | The person who approved. Null when the call stood on policy. |
| `policyId`, `policyVersion` | The policy file that was in force. Version is the date in that file. |
| `playbookId`, `playbookVersion` | The playbook seated on the agent. |
| `namespaceId`, `profileId` | The desk and the standing profile. A record from another namespace does not verify as this desk. |
| `revokeStatus` | `active` or `revoked`. A later record can mark the chain revoked. The earlier record is not rewritten. |
| `prevHash` | Payload hash of the previous Decision Record, or null for the first. |
| `receiptId`, `receiptHash` | The signed receipt this record is about. |
| `result` | `recorded`, `would_have_sent`, `would_have_closed`, `denied`, `escalated`, or `revoked`. |
| `synthetic` | True when the demo auditor key signed it. A demo key is not a live firm key. |

`kind` is `gatepass.decision`. Extra fields fail the check. A changed byte fails the signature, and the verifier withholds the facts.

## Kit

`issueDecisionRecord` signs one record from a receipt that already verifies. `verifyDecisionRecord` checks the signature. Pass `args` and a different object returns `args_mismatch`. Pass `namespaceId` and the wrong desk returns `namespace_mismatch`. Pass `requireActive` and a revoked record returns `revoked`.

`verifyDecisionChain` checks that each `prevHash` is the previous payload hash. `revokeDecisionRecord` appends a link with `revokeStatus: "revoked"` and does not delete the prior record.

`readApprovalRequest` accepts a small object with `withHuman: true`, a tool, an agent, and arguments that include `caseRef`. That is a shape a caller can hand the gate. GatePass does not call another vendor, and this is not a partnership. The gate still issues the Decision Record itself.

Soft forget hides a log row from active recall. The signed Decision Record stays in the export.

## Retention and supervision, as a map

These rows say which field a reviewer would look at. They are not a certification, not a 17a-4 opinion, and not a FINRA 3110 program.

| Reviewer question | Field | Limit |
| --- | --- | --- |
| What exactly was approved? | `argsHash`, `actionHash` | The words of the draft are not stored. The hash is. |
| Who supervised it? | `approverId`, `approverLabel` | Present only when a person decided. Standing policy has no person. |
| Which procedure was in force? | `policyVersion`, `playbookVersion` | The date in the JSON file. Not a filing. |
| Can the file be silently replaced? | `prevHash`, signature | The chain breaks if a middle record changes. This repo does not provide WORM storage. |
| Was authority withdrawn? | `revokeStatus` | A later link says revoked. The earlier signature remains. |
| How long is it kept? | export of the log, including soft-forgotten rows | Retention is the firm's. The demo keeps the file in memory and in the export. |

SEC Rule 17a-4 is a books-and-records rule for broker-dealers. FINRA Rule 3110 is a supervision rule for member firms. The customer firm, if it is a broker-dealer or an RIA, stays the regulated entity. GatePass does not claim those rules are met.

## Check one

```bash
node --import tsx packages/cli/src/main.ts sample --out /tmp/gatepass-decision.json
node --import tsx packages/cli/src/main.ts verify /tmp/gatepass-decision.json
```

The verify page at port 4173 has a Decision record tab for the synthetic sample, and Paste accepts the same JSON.
