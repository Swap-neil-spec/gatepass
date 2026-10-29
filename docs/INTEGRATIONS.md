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

`npm run mcp` starts a stdio server with two synthetic tools, `draft_status_update` and `close_case`. It assigns `drafter-02` to Demo BD ops and uses the frozen desk clock. Notes go to stderr. The protocol stays on stdout.

How a Cursor, Claude, or Hermes-style runner points at it, and what a close challenge looks like, is in [packages/mcp-gatepass/README.md](../packages/mcp-gatepass/README.md).

## What the desk shows

The Tier page names the playbook on the challenge. Assign this playbook writes a decision-log row for the other agent. The log filters by agent and playbook, and the JSON or CSV export includes the receipt id. Shadow mode is unchanged: a yes is would have sent.
