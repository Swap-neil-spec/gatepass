# Upstream example pull request drafts

DRAFT - AWAITING OWNER APPROVAL

Do not open these pull requests until the owner approves.

## Claude Agent SDK

Add a PreToolUse hook that denies a tool call unless GatePass verifies an exact-action receipt for the tool name and arguments.

## OpenAI Agents SDK

Add a tool input guardrail and `needsApproval` resume path that checks the GatePass receipt before the tool executes.

## LangGraph

Call `interrupt()` before the tool node and resume with `Command` only after the receipt matches the paused arguments.

## CrewAI

Register a `before_tool_call` hook that returns False when the receipt is missing, drifted, or already spent.

## NVIDIA NeMo Agent Toolkit

Wrap function invocation with a GatePass check before the function runs.

## NVIDIA NeMo Guardrails

Add an execution rail that calls GatePass verification and refuses the tool when the receipt is not Valid.
