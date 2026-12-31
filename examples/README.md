# GatePass examples

An awesome-list style index of the examples in this repository. Each one runs locally with Sample data.

## Start here

- [Quickstarts](quickstarts): one file per framework, including a CrewAI hook and a gated tool call.
- [gatepass-mcp quickstarts](../docs/quickstarts): MCP clients, LangGraph, the OpenAI Agents SDK, CrewAI, and the Vercel AI SDK.
- [Offline verification](../gatepass-verify/README.md): check a Decision Record with `npx gatepass-verify --sample`.

## By topic

### Verification

- [Verify a sample record](../gatepass-verify/README.md): Valid, Tampered, Revoked, and Unverifiable verdicts, with exit codes.
- [Copy the verifier command](verify.md): the `npx gatepass-verify --sample` command and its expected output.
- [Conformance vectors](../spec/vectors): canonical bytes and signatures that an independent implementation can check.

### Agent integrations

- [MCP proxy](../docs/quickstarts): put GatePass between an MCP client and a tool server.
- [CrewAI hook](quickstarts/crewai_hook.py): hold a tool call until it is approved.
- [Gated call](quickstarts/gate-call.ts): call the gate from TypeScript.
- [Adapters](../open/adapters/README.md): framework adapters and their tests.

### Approver

- [Approver PWA](../apps/approve/README.md): approve the exact arguments with a passkey.

### Audit evidence

- [Evidence bundle](../docs/EVIDENCE.md): export records for an auditor.

## Community

- [Badge](badge/README.md): an "Approvals verified by GatePass" badge you can embed.

Built something? Share it in [Show and tell](https://github.com/Swap-neil-spec/gatepass/discussions/categories/show-and-tell) or open a pull request that adds it here.
