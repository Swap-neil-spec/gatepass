# Framework adapters

Each adapter checks an exact-action receipt before the tool runs. A missing receipt, a changed argument, or a replay does not forward the call.

| Adapter | Command | Pinned SDK |
| --- | --- | --- |
| Claude Agent SDK TypeScript | `npm run example:claude -w @gatepass/adapters` | `@anthropic-ai/claude-agent-sdk@0.3.353` |
| Claude Agent SDK Python | `PYTHONPATH=open/python/gatepass/src:open/adapters/python python3 open/adapters/python/claude_agent.py` | `claude-agent-sdk==0.2.200` |
| Anthropic Messages API | `npm run example:anthropic -w @gatepass/adapters` | `@anthropic-ai/sdk@1.23.0` |
| OpenAI Agents SDK | `npm run example:openai -w @gatepass/adapters` | `@openai/agents@0.24.0` |
| LangGraph | `npm run example:langgraph -w @gatepass/adapters` | `@langchain/langgraph@1.8.1` |
| CrewAI | `PYTHONPATH=open/python/gatepass/src:open/adapters/python python3 open/adapters/python/crewai_hook.py` | `crewai==1.15.54` |
| NeMo Agent Toolkit | `PYTHONPATH=open/python/gatepass/src:open/adapters/python python3 open/adapters/python/nemo_toolkit.py` | `nvidia-nat==1.10.0` |
| NeMo Guardrails | `PYTHONPATH=open/python/gatepass/src:open/adapters/python python3 open/adapters/python/nemo_guardrails.py` | `nemoguardrails==0.25.0` |

`npm run test:adapters` runs the bypass checks. These examples invoke the installed SDK interception point. They do not call a hosted model.
