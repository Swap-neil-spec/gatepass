# @gatepass/mcp-server

MCP server for exact-action approval. Protocol revision 2026-07-28.

Tools:

| Tool | Title | Hint |
| --- | --- | --- |
| `request_approval` | Request approval | not read-only, not destructive, idempotent |
| `get_approval_status` | Get approval status | read-only |
| `verify_receipt` | Verify receipt | read-only |

`request_approval` canonicalizes arguments with RFC 8785 (JCS), then returns a URL-mode elicitation to the phone approver. The client retries with `accept`. The server waits until the passkey ceremony posts a Decision Record, or until the window times out. Decline, cancel, drift, replay, and an idempotency key reused for a different action hash are separate outcomes.

The WebAuthn challenge is the 32-byte action hash followed by a 32-byte nonce.

Stdio is the local transport. Streamable HTTP is the remote transport. Remote HTTP requires an OAuth 2.1 bearer token whose audience is this server's resource URL (RFC 8707). The protected resource metadata document is served for discovery (RFC 9728).

The approver page defaults to `http://localhost:4177`. Set `GATEPASS_APPROVER_URL` when that page lives somewhere else. This package does not deploy that page.

```bash
npx gatepass-mcp-server
```

Set `GATEPASS_TRANSPORT=http` for Streamable HTTP. A non-loopback bind refuses to start without `GATEPASS_OAUTH=required` and `GATEPASS_OAUTH_PUBLIC_KEY`.

Argument values are not written to stderr.

This package is Apache-2.0. It is not published yet. Nothing here is a public launch.
