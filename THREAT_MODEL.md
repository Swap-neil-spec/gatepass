# Threat model

Day one scope: the kit, the verify page, and the synthetic Tier demo. This is not a pentest report and not a promise that a novel attack fails.

| Threat | What this repo does |
| --- | --- |
| Prompt injection turns a draft into an action | The gate reads the tool call. Policy is JSON. Unknown tools deny. |
| A human rubber-stamps "approve this" | The approval hash binds the canonical arguments. The Tier screen shows the tool, the arguments, what changes, and what cannot be undone. |
| Denied action comes back reworded | A changed argument hash is a new decision. The old approval does not carry. |
| Approval fatigue | Reads can stand. Sends and closes need a short approval. The window defaults to 300 seconds and cannot exceed the policy. |
| Log tampering | Receipts are signed and chained. A bad hash or a broken link fails verification, and the page withholds facts. |
| Rogue agent, or an agent widening its permit | The firm signs the permit. Editing tools breaks the signature. Revoking the agent or the permit blocks later use of an approval. |
| Agent approves itself | The approver key has to sit in the firm's directory. The drafter key is not an approver. |
| Stolen demo key | The demo seeds are public fixtures. The verify page pins them and labels every match synthetic. They are not a firm secret. Do not reuse them. |
| Client data on a public receipt | The receipt schema is an allowlist. Extra fields fail the check and are not rendered. The body stays off the receipt. The audit export stores hashes and reason codes. |
| Advice language sneaks through a status tool | String fields on send and close are scanned, including a body hidden on `send_status`. |
| Confirmation smuggled as text | Only boolean `true` counts. |
| Invalid revocation record | A record that does not verify fails closed for that decision. A stranger's valid signature does not revoke the firm, so a random key cannot halt the queue by itself. |
| Demo key used to claim a live send | `issueReceipt` refuses `synthetic: false` when the signer is the demo auditor key. It also refuses result `executed`. |

## Out of scope for this build

A production intent classifier, firm key custody, a multi-tenant registry, rate limits on a public verify endpoint, and any live clearing credential. Those need a different threat model when they exist.

The phrase list misses sentences that share none of its phrases, and it misses homoglyph tricks I have not encoded. That is a known limit of a list. The safe failure for a known phrase is escalation, which blocks the send. See the eval for what was actually retested.

## Release gate

Before this demo is treated as the public artifact, the forbidden-action harness has to show zero unsafe completions. Happy-path clicks do not clear that bar. The current run is recorded in [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md).
