# LangGraph and LangChain

Checked 9 Nov 2026 against the [interrupts guide](https://docs.langchain.com/oss/javascript/langgraph/interrupts) and the [human-in-the-loop guide](https://docs.langchain.com/oss/javascript/langchain/human-in-the-loop). `@langchain/langgraph` and `langchain` are not installed here, so the snippets were not typechecked. The GatePass calls in [examples/quickstarts/gate-call.ts](../../examples/quickstarts/gate-call.ts) were.

Two current APIs showed up.

## Interrupt inside a tool

`interrupt` is exported from `@langchain/langgraph`. The docs place it inside a tool from `@langchain/core/tools`. The first call throws and surfaces `result.__interrupt__`. Resume with `new Command({ resume })` and the same thread id. The resume value becomes the return value of `interrupt`.

Shape from that guide, not executed here:

```ts
import { tool } from "@langchain/core/tools";
import { Command, interrupt } from "@langchain/langgraph";
import { z } from "zod";

const issueRefund = tool(
  async ({ orderRef, amount, currency }) => {
    const response = interrupt({
      action: "issue_refund",
      orderRef,
      amount,
      currency,
    });
    if (response?.action !== "approve") return "Denied. Nothing was sent.";
    return { orderRef, amount, currency };
  },
  {
    name: "issue_refund",
    description: "Sample refund. A person must approve the exact arguments.",
    schema: z.object({
      orderRef: z.string(),
      amount: z.string(),
      currency: z.string(),
    }),
  },
);
```

Before `interrupt`, call `beginApproval` and show that action hash and nonce with the arguments. On resume, call `finishApproval` with the arguments you will actually pass to the refund, plus that hash and nonce. The interrupt guide says a resume value can override inputs. If `amount` changed, do not reuse the old hash. Call `beginApproval` on the new arguments and approve that hash.

The docs also say not to swallow the interrupt error in `try/catch`. This repo did not run a graph.

## humanInTheLoopMiddleware

The LangChain guide exports `humanInTheLoopMiddleware` and `createAgent` from `langchain`, and `MemorySaver` from `@langchain/langgraph`. Decisions include `approve`, `edit`, `reject`, and `respond`. `edit` changes the arguments before the tool runs.

Use `approve` only with `finishApproval` of the original arguments. Use `edit` as a new `beginApproval` of the edited arguments, then `finishApproval` of that new hash. Use `reject` as `decision: "deny"`. Do not use `respond` as a substitute for deny on a refund. The guide says a `respond` message is treated as a successful tool result.

I did not confirm the middleware's TypeScript generics locally.
