# Show HN

DRAFT - AWAITING OWNER APPROVAL

Title: GatePass: exact-action receipts for tool calls

GatePass sits in front of a tool call and refuses the call unless a signed receipt binds the exact arguments. A changed amount, a replay, or a missing receipt does not reach the tool.

The check runs offline with `npx gatepass-verify`. Guard is a fail-closed MCP proxy. A person approves on a separate page. The caller cannot approve itself.

Measured Dec 19, 2026 on Node v22.24.0: see bench/latency.md for verify-only and gated-path numbers. S1 to S18 conformance is in the MCP proxy suite. Replay checks signatures, previous hashes, and Merkle inclusion.

This is not a certification.
