# Framework quickstarts

These notes show where a person approves a tool call, and where that approval has to call GatePass so the exact arguments are signed.

The shared call is [examples/quickstarts/gate-call.ts](../../examples/quickstarts/gate-call.ts). It is typechecked and tested. It does not import a framework SDK.

`beginApproval` stops the call. It does not run the tool, and it does not return a secret a caller can use to approve. `finishApproval` records a Sample decision only for the exact arguments that were started, and only once. The challenge expires after 5 minutes. If the arguments change, finish does not match. On a live proxy, the person approves on the page on this computer. An approval sent on the tool call is refused.

| Guide | What was checked on 9 Nov 2026 | Installed here |
| --- | --- | --- |
| [MCP clients](mcp-clients.md) | Claude Desktop and Cursor config docs | No app was launched |
| [OpenAI Agents SDK](openai-agents.md) | openai.github.io human-in-the-loop guide | `@openai/agents` was not installed |
| [LangGraph and LangChain](langgraph.md) | LangChain interrupt and human-in-the-loop docs | `@langchain/langgraph` was not installed |
| [Vercel AI SDK](vercel-ai-sdk.md) | ai-sdk.dev tool approval docs | The `ai` package was not installed |
| [CrewAI](crewai.md) | docs.crewai.com tool hooks and tasks | CrewAI was not installed |

The npm name is `gatepass-mcp`. The package is private and is not published.
