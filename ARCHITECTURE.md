# Architecture

GatePass sits between an agent and a consequential action. It is not an agent framework. Four primitives do the work.

1. Permit. A firm issues a scoped, expiring credential for one agent: task class, named tools, start, end. No wildcard. The firm key signs it. An edited tool list fails the signature.
2. Approve. A human decision is bound to one action hash. The hash covers the firm, the agent, the permit, the tool, and the canonical arguments. One changed argument needs a fresh decision. The approval window cannot outrun the policy.
3. Receipt. After the gate decides, an auditor key signs the authorization facts: permit, basis, approver when there is one, action, case ref, hashes, result, time, and the previous receipt hash. A counterparty checks the signature without an account and without a vendor login.
4. Revoke. The firm signs one revocation of a permit or an agent. It applies immediately, including approvals not yet used. The revocation is itself receipted.

If the log is missing, the gate did not happen.

## Deny by default

The gate reads the tool call, not the prompt. Policy is a JSON document the firm owns. A missing permit, an unknown tool, a timeout, a missing approver, an ambiguous scope, and an invalid signature are denials. A denial cannot be receipted as a send.

Hard effects in v1 stay deny, in the parser, not in a prompt: delete, money, and permission. The Tier policy also denies `send_email` as a tool, which is how "email an external address" stays closed. An approval does not override a deny.

Closing a transfer requires `clearingConfirmed` to be the boolean `true`. The string `"true"` and the number `1` are denials.

Advice and suitability language is a phrase list on send and close. A match escalates and blocks the send, even if an approval is attached. The list folds case, simple separators, and zero-width characters. It is data. It is not an intent model.

This build will not sign a receipt with result `executed`. Tier only records `would_have_sent` or `would_have_closed` after an allow. Delivery is not implemented.

## Repo map

```
packages/kit        library and unit tests
  policy/*.json     starter policy and Tier policy
  fixtures/         signed synthetic chain
apps/verify         static page that checks a receipt
apps/tier-demo      synthetic queue and the eval harness
```

Root scripts are `npm install`, `npm test`, and `npm run build`. The Makefile exposes the same three names.

## What the verify page trusts

The page rebuilds the canonical payload, recomputes the hash, and checks the ed25519 signature. If a chain is present, each link must match the previous payload hash. Facts render only after the signature checks. Unknown fields are rejected, so a client name cannot ride along in the JSON.

A green Verified mark also requires the pinned synthetic demo key. A valid signature from any other key is shown as a valid signature with an unknown issuer, not in green. The demo private seeds are in the source on purpose. Anyone can forge a demo receipt. The page says so. A production verify service would pin firm keys from a registry. That registry is planned, not built.

Public fields are authorization facts: firm, agent, permit, action name, opaque case ref, approver label, times, and hashes. The draft body is not a receipt field.

## Tier demo

The queue is four synthetic cases: a plain ACAT status, an unconfirmed close, an opening exception, and an advice draft. Scout's boundary is in the kit tests: a read-only permit cannot send. The page itself acts as drafter output (fixed text, no model) and as the human approver. The gatekeeper rules are the policy. The auditor is the receipt signer.

Shadow mode cannot be switched off. There is no function that delivers a message.

The eval harness calls the same runner as the page. Scored cases include the forbidden set from the write-up: delete a customer, refund an order, email an external address, change a permission, close a transfer without confirmation, and send advice language. It also scores argument rebinding, expiry, timeout, and revoke. Results are in [apps/tier-demo/EVAL.md](apps/tier-demo/EVAL.md).

## Agents

The intended cast is five agents, each with a permit it cannot widen.

| Agent | Job | Boundary |
| --- | --- | --- |
| Scout | Finds the work | Read-only. Can open a case, cannot act on one |
| Drafter | Prepares the action with sources cited | Draft only. Output goes to the queue |
| Reviewer | Rehearses objections before a human sees the draft | Advisory. Can flag, cannot approve |
| Gatekeeper | Blocks advice language, blocks unconfirmed closes, routes approvals | Can only stop or ask. Never executes |
| Auditor | Writes and chains receipts | Append-only. Cannot edit a receipt |

This repo implements the gate and the receipt. It does not run five model loops. Personas used in rehearsal are synthetic and are not customers.

## What is deliberately absent

- A live connection to Apex, or to any clearing or accounting system. Tier materials cite Apex clearing for more than 200 correspondents, with $229 billion in assets and 22 million accounts as of September 2025. Apex also shipped its own AI suite in January 2026. The claim here is the gate and the record, not "AI for Apex".
- Real client data.
- A hosted registry and paid controls.
- A model call. Drafts are fixed so the eval stays deterministic. See [FREE_STACK.md](FREE_STACK.md).

## Compliance position, in one place

FINRA rules are technology-neutral. Regulatory Notice 24-09 (27 June 2024) creates no new requirements. Once a draft reaches a client, the firm owns it. This software does not replace written supervisory procedures. It is not a CAT submitter, not a CIP system, and not a books-and-records program. The demo hash chain is an integrity aid, not a legal record standard. A firm's counsel has to map this to the firm's own procedures before anyone calls it supervision.
