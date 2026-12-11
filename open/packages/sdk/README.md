# @gatepass/sdk

TypeScript hook for the MCP client. `callWithExactApproval` calls GatePass `request_approval`, then calls the tool with the Decision Record in `_meta["com.usegatepass/receipt"]`. That is the field GatePass Guard reads.

A result that is not an approved Valid receipt does not call the tool. Pass `needsApproval` to skip the ask for a read.

`asToolClient` adapts a `@modelcontextprotocol/client` `Client`. Arguments are canonicalized with the shared RFC 8785 function before the approval request and the tool call, so both sides see the same bytes.

This package is Apache-2.0. It is not published yet.
