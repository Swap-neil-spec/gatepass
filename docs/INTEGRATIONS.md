# Integrations

29 October 2026. GatePass is still permit, approve, signed receipt, revoke. This note is how a tool call goes through that path, and how a second agent reuses the same playbook.

## Posture

The customer firm stays the regulated entity. GatePass is the control plane and the evidence layer. It is not legal advice, and it is not a broker-dealer.

The demo keys in the kit are public fixtures. They are not production secrets. A receipt signed with the demo auditor key is marked synthetic.

Hermes Agent (Nous Research, MIT) is the inspiration for a tool list, a person on a high-impact call, fail-closed unattended mode, and a log that survives the next agent. This repo does not vendor that runtime, does not ship its code, and does not use its name as the product. No NOTICE file is required, because no Hermes source was copied. If that changes, add the license notice with the copy.

## Wrap one tool

`createGateway` loads a policy and a playbook. `assignPlaybook` seats an agent. `wrapTool` refuses to run until that seat exists. A high-risk tool returns `challenge` until the same arguments come back with `decision: "approve"`. The callback runs only after the gate allows the call. The receipt for a send is `would_have_sent`, not a claim that a client was contacted.

```ts
import { createGateway, wrapTool } from "@gatepass/kit";
import policy from "@gatepass/kit/policy/tier.json" with { type: "json" };
import playbook from "@gatepass/kit/policy/playbook-tier.json" with { type: "json" };

const gateway = createGateway({ policy, playbook });
gateway.assignPlaybook("drafter-02", playbook.id);

const sendStatus = wrapTool({
  name: "send_status",
  argsSchema: { required: ["caseRef", "template"], types: { caseRef: "string", template: "string" } },
  risk: "high",
  policyId: policy.id,
}, gateway);

const result = await sendStatus.invoke({
  agentId: "drafter-02",
  agentRole: "drafter",
  args: { caseRef: "ACAT-1182", template: "pending_at_clearing" },
  now: "2026-10-28T18:02:14.000Z",
  decision: "approve",
  execute: (args) => ({ shadow: true, args }),
});
```

Omit `decision` and the same call returns `status: "challenge"` without running `execute`. Pass `unattended: true` and a high-risk call is a denial. `gateway.revokeAgent(agentId, now)` blocks the next call. `gateway.assignPlaybook("drafter-03", playbook.id)` seats a second agent on the same playbook. `exportJson` and `exportCsv` list playbook id and receipt id together.

A high-risk tool cannot be scoped `always` in the playbook file. The parser rejects that.

## MCP stub

`npm run mcp` starts a stdio server with `draft_status_update`, `send_status`, `send_client_message`, and `close_case`, plus `assign_playbook`, `get_governance_profile`, `search_decision_log`, and `forget_decision`. It assigns `drafter-02` to Demo BD ops in namespace `ns_demo_bd` and uses the frozen desk clock. Notes go to stderr. The protocol stays on stdout. A tool argument cannot point the call at another namespace. A routed `tools/call` without an exact-arg permit returns an experimental SEP-2643 denial. The note is [MCP_SEP2643.md](MCP_SEP2643.md). That note is a draft reading, not an MCP standard.

How a Cursor, Claude, or Hermes-style runner points at it, and what a close challenge looks like, is in [packages/mcp-gatepass/README.md](../packages/mcp-gatepass/README.md).

## What the desk shows

The Tier page names the playbook on the challenge. Assign this playbook writes a decision-log row for the other agent. The log filters by agent and playbook, and the JSON or CSV export includes the receipt id. Shadow mode is unchanged: a yes is would have sent.

## Supermemory-inspired continuity (what we take / what we don't)

GatePass is still the authenticator. Supermemory is memory infrastructure. We do not ship their learner, their vector graph, or a chat-memory product, and we do not bundle an API key or claim a partnership.

What we take, in GatePass words:

- A namespace is the desk. Policy, playbook, permit, profile, and the decision log are opened for that namespace by the host. The host resolves it from the authenticated caller. The namespace string is not a credential. Desk A cannot read desk B.
- A standing profile is attached to the desk without a search: approvers, risk classes, retention, and the default playbook. `assignPlaybook` binds that same profile onto the next agent. The second agent does not start from an empty policy.
- `forgetDecision` and `supersedeDecision` drop a row from active recall and leave it in the audit export. The demo does not hard-erase a decision.
- One kit and one MCP stub serve Cursor, Claude, Hermes-style, and custom runners. Permits, receipts, and playbooks stay in that process. There is not a second control plane per harness.
- The kit runs on the machine that imports it. No network call is required. That is the self-host and air-gap path for this repo. It is not a SOC 2 report, and GatePass does not claim one.

What we do not take: a memory graph, dreaming, retrieval over chat, or a filesystem of memories. Later, a firm could point a separate memory service at agent chat while GatePass keeps action governance. That memory service would be optional, and it would not approve a tool call.

The patterns are the ones used by continuity systems such as namespaces, profiles, and an audited forget. The regulated entity remains the customer firm.

## Decision Record

A gated call now also emits a signed Decision Record: argument hash, approver, policy version, playbook version, revoke status, and the previous record's hash. The spec is [DECISION_RECORD.md](DECISION_RECORD.md). `gatepass verify` checks the file with no account. The MCP proxy appends that JSON to a completed `tools/call`. Paste accepts the same file on the verify page.

## Stripe-shaped fixture and AER-1

`npm run treasury -- demo --out /tmp/gatepass-treasury` writes Decision Records for four fixture call shapes: outbound transfer, payout, vendor payment, and currency conversion. Stripe enforces the limit; GatePass gives you the receipt your auditor can verify offline. There is no Stripe key and no network call. The note is [packages/stripe-treasury/README.md](../packages/stripe-treasury/README.md).

`npm run aer1 -- export` writes an AER-1 receipt for one of those records. `gatepass verify` reads it. The corpus pass, skip, and mismatch counts are in [AER1.md](AER1.md).
