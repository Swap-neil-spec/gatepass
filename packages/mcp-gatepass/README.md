# GatePass MCP proxy

A small stdio proxy. A `tools/call` is denied unless the desk playbook allows it. A high-risk call returns a challenge and does not run. The same arguments with `gatepassDecision` set to `approve` bind those arguments, run the local callback, and append a signed Decision Record. Four more tools carry the desk profile and the decision log. The process does not speak to a counterparty, and it does not load another agent runtime.

The desk firm stays the regulated entity. GatePass is the control plane and the evidence layer. This stub is not a broker-dealer and it is not legal advice. The keys are the public demo keys. Do not use them for a live firm.

Hermes, Cursor, and Claude can point a tool runner at this process. The patterns borrowed are a tool list with schemas, a person on the high-risk call, fail-closed when nobody is there, and a log that names the playbook. No Hermes source is included.

## Run

From the repo root:

```bash
npm run mcp
```

The process reads MCP frames on stdin and writes frames on stdout. Notes go to stderr. The clock is frozen at the synthetic desk time so a receipt matches the demo window.

On startup the stub assigns `drafter-02` to the playbook `Demo BD ops` inside namespace `ns_demo_bd`. `assign_playbook` seats another synthetic agent on that same standing profile. The namespace comes from the process, not from a tool argument.

Point Claude, Cursor, or any other MCP client at this process. The client config below is the whole integration. There is no vendor login inside the proxy.

## Point a client at it

Use the node command so the client's stdout stays the protocol:

```json
{
  "mcpServers": {
    "gatepass": {
      "command": "node",
      "args": ["--import", "tsx", "packages/mcp-gatepass/src/server.ts"],
      "cwd": "/absolute/path/to/gatepass"
    }
  }
}
```

## Tools

The process is one namespace, `ns_demo_bd`. A tool argument cannot switch desks. `get_governance_profile` returns the standing profile. `assign_playbook` seats another synthetic agent on that same profile. `search_decision_log` reads this namespace only. `forget_decision` hides a row from active recall and leaves it in the audit when `includeForgotten` is true.

`draft_status_update` drafts a note. Under this playbook a draft stands, and the receipt says `recorded`. It does not use the denial envelope below.

`close_case`, `send_status`, and `send_client_message` need an exact-arg permit. A `tools/call` that does not already have one returns an experimental SEP-2643 denial. The shape is the draft at commit `36d1052`, described in [docs/MCP_SEP2643.md](../../docs/MCP_SEP2643.md). It is not an MCP standard. The playbook route picks the hint: `close_case` is attended (`url`), `send_status` is the reviewer queue (`task`), and `send_client_message` is one exact call (`authorization_remediation`). Echo `authorizationContextId` on the retry. A change in the arguments is rejected. `unattended: true` is a denial.

`callDemoTool` can still pass `gatepassDecision` on the same invocation. `tools/call` for those three tools cannot. The protocol path wants the handle. After a correlated approval the receipt result is `would_have_closed` or `would_have_sent`. The callback only echoes a shadow flag. `clearingConfirmed` must be `true` on a close.
