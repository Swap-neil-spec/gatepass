# OpenAI Agents SDK

Checked 9 Nov 2026 against the [human-in-the-loop guide](https://openai.github.io/openai-agents-js/guides/human-in-the-loop/) and the [tools guide](https://openai.github.io/openai-agents-js/guides/tools/). `@openai/agents` is not installed in this repo, so the SDK snippet below was not typechecked. The GatePass calls in [examples/quickstarts/gate-call.ts](../../examples/quickstarts/gate-call.ts) were.

The SDK pauses a tool when `needsApproval` is `true` or an async function that returns true. The run result exposes `interruptions`. Approve with `result.state.approve(interruption)` or reject with `result.state.reject(interruption)`, then resume with `run(agent, result.state)`.

Shape from that guide, not executed here:

```ts
import { Agent, run, tool } from "@openai/agents";
import { z } from "zod";

const issueRefund = tool({
  name: "issue_refund",
  description: "Sample refund. A person must approve the exact arguments.",
  parameters: z.object({
    orderRef: z.string(),
    amount: z.string(),
    currency: z.string(),
  }),
  needsApproval: true,
  execute: async (args) => args,
});

const agent = new Agent({
  name: "Sample refunds",
  instructions: "Use issue_refund only for the Sample order the person named.",
  tools: [issueRefund],
});

let result = await run(agent, "Refund Sample order ORD-1001 for 12.50 USD.");
if (result.interruptions?.length) {
  for (const interruption of result.interruptions) {
    result.state.approve(interruption);
  }
  result = await run(agent, result.state);
}
```

When the run pauses, call `beginApproval` with the arguments the person is looking at and keep the action hash and the nonce. After `state.approve`, call `finishApproval` with that same hash, that nonce, and those same arguments. Then run your refund. If the arguments changed, the hash will not match and GatePass will not treat the call as approved. A second finish with the same nonce does not run the tool.

`state.reject` should call `finishApproval` with `decision: "deny"`. The tool must not run.

`needsApproval` as a function is called only after the arguments parse, according to the guide. Malformed arguments fail closed. This repo did not exercise that path.
