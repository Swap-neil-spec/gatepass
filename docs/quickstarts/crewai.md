# CrewAI

Checked 9 Nov 2026 against the [tool call hooks](https://docs.crewai.com/edge/en/learn/tool-hooks) page and the [tasks](https://docs.crewai.com/edge/en/concepts/tasks) page. CrewAI is not installed here. The Python file [examples/quickstarts/crewai_hook.py](../../examples/quickstarts/crewai_hook.py) was parsed for syntax only. It was not executed, and it was not imported against CrewAI.

`Task(human_input=True)` asks a person to review the task's final answer. The tasks page describes it that way. It does not gate a tool call. An agent can still run a refund before that review. Use a `PRE_TOOL_CALL` hook instead.

The hooks page shows `request_human_input` on the hook context, and `HookAborted` to stop the tool. The same page says to mutate `tool_input` in place. A later hook can change that dict after the person has looked at it. GatePass will not treat the call as approved if the arguments no longer match the action hash.

Shape from that page, not executed here:

```python
from crewai.hooks import HookAborted, InterceptionPoint, ToolCallHookContext, on

@on(InterceptionPoint.PRE_TOOL_CALL, tools=["issue_refund"])
def require_approval(ctx: ToolCallHookContext) -> None:
    shown = dict(ctx.tool_input)
    response = ctx.request_human_input(
        prompt=f"Approve {ctx.tool_name} with these exact arguments?",
        default_message=f"{shown}\nType yes to approve:",
    )
    if response.lower() != "yes":
        raise HookAborted(reason="denied by operator", source="gatepass")
    if dict(ctx.tool_input) != shown:
        raise HookAborted(reason="arguments changed after approval", source="gatepass")
```

That last check is the exact-args rule inside the process. It is not a Decision Record. To sign one, call the same `beginApproval` and `finishApproval` functions from [gate-call.ts](../../examples/quickstarts/gate-call.ts) with `shown`, from whatever bridge you use to reach Node. If `ctx.tool_input` changes after the yes, do not finish with the earlier arguments.

I did not confirm the import path `crewai.hooks` by installing the package. It is the path printed on the docs page above.
