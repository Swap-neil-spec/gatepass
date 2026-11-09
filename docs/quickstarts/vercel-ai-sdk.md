# Vercel AI SDK

Checked 9 Nov 2026 against the [tool reference](https://ai-sdk.dev/docs/reference/ai-sdk-core/tool) and the [tool approvals guide](https://ai-sdk.dev/docs/agents/tool-approvals). The `ai` package is not installed here, so this snippet was not typechecked. The GatePass calls in [examples/quickstarts/gate-call.ts](../../examples/quickstarts/gate-call.ts) were.

Current docs say `needsApproval` on `tool()` is deprecated. New code sets `toolApproval` on `generateText`, `streamText`, or `ToolLoopAgent`. A manual decision returns `'user-approval'`. `generateText` does not pause the process. It returns `tool-approval-request` parts, and a later call continues after the app supplies the decision.

Shape from those docs, not executed here:

```ts
import { generateText, tool } from "ai";
import { z } from "zod";

const issueRefund = tool({
  description: "Sample refund. A person must approve the exact arguments.",
  inputSchema: z.object({
    orderRef: z.string(),
    amount: z.string(),
    currency: z.string(),
  }),
  execute: async ({ orderRef, amount, currency }) => ({ orderRef, amount, currency, sent: false }),
});

const first = await generateText({
  model: "anthropic/claude-sonnet-5.5",
  prompt: "Refund Sample order ORD-1001 for 12.50 USD.",
  tools: { issueRefund },
  toolApproval: { issueRefund: "user-approval" },
});
```

When the result contains a `tool-approval-request`, call `beginApproval` with that tool's input and keep the action hash and the nonce. When the person approves, call `finishApproval` with the same input, that hash, and that nonce before `execute` runs. A changed amount does not match. A denial uses `decision: "deny"` and must not call `execute`. The nonce works once.

The docs also say `needsApproval` still works as a compatibility fallback, and that provider-executed tools do not use this approval path. I did not verify either behavior in a local install. The model id in the snippet is the example from the docs I read. It is not a claim that this repo called that model.
