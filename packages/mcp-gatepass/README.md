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

`draft_status_update` drafts a note. Under this playbook a draft stands, and the receipt says `recorded`.

`close_case` asks to close. The first call returns a challenge and does not run the callback. Send the same arguments again with `gatepassDecision` set to `approve` or `deny`. `clearingConfirmed` must be `true`. `unattended: true` is a denial.

```json
{
  "caseRef": "ACAT-1182",
  "clearingConfirmed": true,
  "gatepassDecision": "approve"
}
```

The receipt result is `would_have_closed`. The callback only echoes a shadow flag.
