# gatepass

Python hook for the MCP SDK (`mcp` 2.3). `call_with_exact_approval` calls GatePass `request_approval`, then calls the tool with the Decision Record in `meta["com.usegatepass/receipt"]`.

Pass `session.call_tool` as `tool` and the GatePass session's `call_tool` as `approver`. `ClientSession.call_tool` accepts `meta`.

A result that is not an approved Valid receipt does not call the tool.

This package is Apache-2.0. It is not published yet.
