# Draft SEP-2643 and SEP-2848 prototype

3 December 2026. This is an implementation note for a local experimental prototype. It is a draft reading of drafts. It is not an MCP standard, and it is not a conformance claim. The records are designed to support recordkeeping of a synthetic desk. Nothing in this stub is sent to a counterparty.

Elicitation is the consent step. The Decision Record is the authorization record. An outcome entry says what the task did with that decision. An approval, by itself, is not proof that the tool ran.

## Draft revisions this note follows

- Elicitation, specification revision 2026-07-28. The file read was `docs/specification/2026-07-28/client/elicitation.mdx` on main at commit `2bbace557bbf2cb5d03d6f9b48905415cd7607b0` (24 November 2026). That commit says it fixes small documentation errors and does not change requirements. Form mode, URL mode, `InputRequiredResult`, `elicitation/create`, `requestState`, `inputResponses`, and the actions `accept`, `decline`, and `cancel` are from that text. An empty `elicitation` object means form mode only.
- SEP-2643, pull request 2643, commit `36d1052cc930370c10df2d694ae0db1a1aa85c50` (16 November 2026). The denial envelope already on this branch follows that commit. See `docs/MCP_SEP2643.md`. The pull request was still a draft when that note was written.
- Actionable Denials, the continuation named in the 26 November 2026 SEP-2643 thread. The text read was ext-auth pull request 43, commit `bceccc59b8ec8f543f6b15965dccedddb2d188d7`, still a draft on 3 December 2026. Its extension id is `io.modelcontextprotocol/actionable-denials`.
- SEP-2848, pull request 2848, commit `e21df253e8d197076c1240ee6524a43d8e0e4a7b`. That was the head on 3 December 2026. The pull request was still a draft. The extension id in that text is `io.modelcontextprotocol/tool-approval`.

## The command

From a checkout with dependencies installed:

```bash
npm run prototype:sep
```

The command builds a demo session with the demo keys, reads the sample arguments in `packages/mcp-gatepass/prototype/samples/`, and writes Decision Records and outcome entries under `packages/mcp-gatepass/prototype/out/`. That directory is gitignored. It then runs `gatepass verify` on each Decision Record with the arguments that record is bound to. The stable lines are checked against `packages/mcp-gatepass/prototype/expected.txt`.

What the run shows:

1. `consent_close` returns `input_required` with `elicitation/create` in form mode and a `requestState`. The message shows the exact arguments. The form asks for `confirm: true`.
2. A retry that echoes the handle with any other arguments is rejected. The original request stays open. The rejection is a denied Decision Record, and `gatepass verify` checks it.
3. An accept with `confirm: true`, the same `requestState`, the same arguments, and the local `presence` fixture writes an exact-arg Decision Record. `gatepass verify` checks it. The result on this stub is `would_have_closed`.
4. A decline writes a signed refusal. The Decision Record result is `denied`, and `gatepass verify` checks the signature and the arguments.
5. `send_status`, when the request declares Tasks, returns a task handle and does not run the tool. A second call with the same arguments joins that task.
6. A server-side approval re-evaluates and runs the shadow callback once. The completed task carries disposition `approved-executed` and a Decision Record. A second approval does not run the callback again.
7. A server-side refusal is `denied-not-executed` and does not run the callback.
8. A thrown callback is `execution-error`. A dropped callback result is `outcome-unknown`. A claim with no start is `approved-not-executed`. `outcome-unknown` does not become `approved-executed`.
9. If the agent is revoked before the approval is applied, re-evaluation records `denied-not-executed` and does not run the callback.

The same paths are covered by `packages/mcp-gatepass/test/consent.test.ts`, `packages/mcp-gatepass/test/sep2848.test.ts`, and `packages/mcp-gatepass/test/prototype.test.ts`.

## How the two steps are split

The form is consent. The person sees the arguments and either confirms them, declines, or cancels. `confirm: false` does not count as consent, and the request stays open. Decline and cancel spend the request and write the refusal.

The server does not treat the form body as a new set of arguments. It compares the retried `tools/call` arguments with the arguments stored on the permit request. If they differ, the call is rejected even when `confirm` is true. The Decision Record `argsHash` is the kit digest of the arguments that were actually presented to the gate.

On the task path the client holds a task id. The approval stays in this process. `settleReviewerTask` is the fixture for that server-side decision. It is not an MCP method, and the client cannot call it as a tool. After it runs, `tasks/get` returns the disposition on the nested `CallToolResult` under `io.modelcontextprotocol/tool-approval-disposition`.

Each task disposition is also a signed outcome entry of kind `gatepass.outcome`. That entry names the task, the argument hash, the disposition, whether a callback invocation was counted, and the Decision Record id when one exists. `execution-error`, `outcome-unknown`, and `approved-not-executed` have no Decision Record of execution. `gatepass verify` is for Decision Records. The prototype checks the outcome signature itself.

The effect field is local. `shadow` means the stub callback returned and the desk did not contact a counterparty. `did-not-occur` means this task did not start the callback. `unknown` means the prototype will not say the effect happened and will not say it did not.

## Where this prototype and the drafts disagree

These are the places the drafts do not say the same thing, or say something this stub does not do. The list is the reading as of 3 December 2026.

1. SEP-2848 at `e21df253` says a requestable denial whose request did not declare Tasks must return JSON-RPC `-32021`. Actionable Denials at `bceccc59`, and SEP-2643 commit `36d1052`, use `remediation: undisclosed` and put the remedy in `content`. The SEP-2848 limitations section says the Actionable Denials draft does not contain the `-32021` rule yet. The `bceccc59` text still says undisclosed. This prototype keeps undisclosed, which is what the SEP-2643 tests on this branch already require.
2. SEP-2848 says it does not emit `authorizationContextId`, because the task id correlates the denial. Actionable Denials still defines that handle. This stub still emits it, including on tasks.
3. Commit `36d1052` uses the extension id `io.modelcontextprotocol/structured-authorization-denials`. Actionable Denials uses `io.modelcontextprotocol/actionable-denials`. The stub advertises both, and also advertises `io.modelcontextprotocol/tool-approval`. Advertising both denial ids records the rename. It does not settle which id a client must send.
4. SEP-2848 leaves the placement of `execution-error` and `outcome-unknown` open: this extension, Actionable Denials, or Tasks. The prototype puts every disposition on the `CallToolResult` `_meta` key named in the `e21df253` text.
5. The `e21df253` text adds `approved-not-executed` for a claim whose invocation never started. Earlier notes on the pull request listed four dispositions and did not name that one. This prototype records all five values from the head commit.
6. Actionable Denials use case 1 specifies URL-mode elicitation. The 2026-07-28 elicitation section also defines form mode. `consent_close` uses form mode. `close_case` still uses URL mode, as `docs/MCP_SEP2643.md` describes. The form response uses `remediation: available` and no `remediationHints`, because that draft allows an available denial to carry the remedy in the result shape. The form is not a new hint type.
7. The elicitation text says a URL-mode `accept` means the user consented to the interaction, not that the out-of-band page finished. The existing `close_case` path treats `accept` plus the same `requestState` as the local approval fixture. The form path is the one where consent is `confirm: true`.
8. SEP-2848 dropped the synchronous `requestState` path for approval input and collects that input with `tasks/update`. This prototype keeps synchronous form elicitation for consent, which matches the 2026-07-28 retry, and uses the task for the async path without an input round. `tasks/update` is not implemented. The two in-task capability questions in SEP-2848 are still open in that draft.
9. When the tool callback throws, the kit returns `execute_failed` with no receipt and `executed: false`. SEP-2848 says `execution-error` may still have had a side effect, and that result must not carry the denial envelope. The prototype follows the SEP on the wire: no envelope, no success Decision Record, and the text says a side effect may have occurred. The missing kit receipt is not treated as proof that nothing happened.
10. For `outcome-unknown` the fixture runs the shadow callback, drops the return value, and writes no success Decision Record. A later settle does not run it again. The approval is not rewritten as `approved-executed`.
11. The kit stores a denial on the policy basis, so a refusal Decision Record has no approver name. The signature is the demo auditor signature over that row. An accept row names the approver. `presence` set to `webauthn_local` is the same local fixture the rest of the stub uses. This process does not perform a WebAuthn ceremony.
12. SEP-2848 says duplicate argument member names must be rejected where the request first enters a trusted parser. This stub sees arguments after `JSON.parse`, which has already collapsed duplicates. That check is not implemented.
13. The claimed-but-still-working poll, `tasks/cancel`, `notifications/tasks`, TTL expiry, submission keys, and the AuthZEN example binding are not implemented. The reviewer decision is an in-process fixture. `settleReviewerTask` moves the task from `working` to `completed` in one call, so a client cannot observe the post-claim `working` state on this stub.
14. Results on this stub are `would_have_sent` or `would_have_closed`. The shadow callback does not contact a counterparty. The Decision Record is designed to support recordkeeping of the decision. It is not evidence that a transfer occurred.
15. At-most-once in this prototype is one callback invocation for one task. A second route to the same effect is outside the stub. SEP-2848 says the same limit: the guarantee covers calls that go through this task, not every path that could cause the effect.
