# MCP authorization denials, experimental

26 November 2026. This note is a local reading of draft SEP-2643, Structured Authorization Denials. It is not an MCP standard, not a conformance suite, and not a claim that a client and this stub interoperate.

The text implemented here is commit `36d1052cc930370c10df2d694ae0db1a1aa85c50` on [pull request 2643](https://github.com/modelcontextprotocol/modelcontextprotocol/pull/2643), committed 16 November 2026. The pull request was still a draft on 26 November 2026. The last pull-request comment is 23 November 2026 and did not change that commit. An older mirror of the SEP, generated from `40123d1` on 29 September 2026, was not used. Field names below are from `36d1052`.

The extension identifier in that commit is `io.modelcontextprotocol/structured-authorization-denials`. The envelope sits in `_meta` under `io.modelcontextprotocol/authorization` when the denial is a result. The stub speaks stdio `tools/call` and `tasks/get` only. It does not speak `resources/read` or `prompts/get`, so it does not emit JSON-RPC error `-31403`.

The Tasks shapes follow the [Tasks extension](https://tasks.extensions.modelcontextprotocol.io/specification/2026-07-28/tasks) dated 2026-07-28, which that commit's examples also use. URL elicitation follows the [2026-07-28 elicitation section](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation). Client capabilities are read from the request `_meta` key `io.modelcontextprotocol/clientCapabilities`. An earlier `initialize` declaration is not enough. The Tasks text says a server must not return a task unless that request declared the extension.

## What the stub emits

A routed tool has no matching exact-arg permit until a correlated approval records one. The playbook file names the route. `close_transfer` is `attended`. `send_status` is `reviewer`. `send_client_message` is `transaction`. The MCP names are `close_case`, `send_status`, and `send_client_message`. A draft stays on standing policy and does not use this envelope.

The permit request stores the canonical argument hash. The handle `authorizationContextId` is an opaque `authzctx_` value. It does not contain the tool or the arguments. Echo it on retry as `io.modelcontextprotocol/authorization-context-id`. The handle is not the approval. A missing handle, or a handle this process does not know, is not an error by itself. The call is evaluated again, and an approval flag on that call does not run the tool.

| Hint in this draft | When this stub emits it | What it emits | Not implemented |
| --- | --- | --- | --- |
| `url` | Playbook route `attended`, and the request declared `elicitation.url` | `InputRequiredResult` with `resultType` `input_required`. The hint is `{ "type": "url" }` and carries no URL. The URL is `https://example.com/gatepass/approve` inside `inputRequests.gatepass_approval`. `requestState` is opaque. The envelope remediation is `available`. | No page is served. The URL is a fixture host, not a GatePass host. Safe-URL and phishing checks from the elicitation section are not implemented. `tasks/update` is not implemented. |
| `task` | Playbook route `reviewer`, and the request declared `io.modelcontextprotocol/tasks` | `CreateTaskResult` with `resultType` `task`, `status` `working`, `createdAt`, `lastUpdatedAt`, `ttlMs`, and `pollIntervalMs`. The hint is `{ "type": "task" }`. `tasks/get` repeats that envelope while the task is `working`. | `tasks/update`, `tasks/cancel`, and `notifications/tasks` are not implemented. TTL expiry is not implemented. The reviewer decision is an in-process fixture, not a ticket system. A retried `tools/call` does not approve the task. The draft says the client does not retry a task and has nothing to echo. |
| `authorization_remediation` | Playbook route `transaction` | `CallToolResult` with `isError: true` and remediation `available`. The hint type is `authorization_remediation`. `authorization_details` is one object of local type `gatepass_exact_call`, with `tool`, `arguments`, and `args_hash`. `authorization_reference` is omitted because the permit is single use. | No OAuth authorization server, no access token, and no scope challenge. The local type is not an IANA RAR type. Presenting the same `authorization_details` back does not approve the call. |
| none, `undisclosed` | The playbook has a remedy, and this request did not declare the capability that remedy needs | `CallToolResult` with `isError: true`, remediation `undisclosed`, no `remediationHints`. The remedy is described in `content`. An empty `elicitation` object counts as form mode only, which is the 2026-07-28 rule, so it does not unlock the URL. | The stub does not try to detect a premature unchanged retry and fail it. A repeated call with the same arguments returns the same open permit request. |
| none, `unavailable` | The reviewer refuses, the caller sets `unattended`, the agent is revoked, the correlated arguments differ, or the permit request is already settled | `CallToolResult` with `isError: true`, remediation `unavailable`, no hints. Argument drift also writes a denied Decision Record for the arguments that arrived. The original permit request stays open when the arguments differ. | HTTP `WWW-Authenticate` is not emitted. That includes `insufficient_scope`, `insufficient_authorization`, and `transaction_authorization_required`. |

`reason` is always `insufficient_authorization`, the only value this draft defines.

## Approval and the Decision Record

An attended retry sends `inputResponses.gatepass_approval.action` of `accept`, the same `requestState`, the echoed handle, the same arguments, and `presence` set to `webauthn_local`. A transaction retry sends `gatepassDecision` `approve`, the echoed handle, the same arguments, and the same presence flag. A reviewer approval is `settleReviewerTask` in this process, then `tasks/get`. The presence flag is the same local fixture the rest of the stub already uses. This process does not perform a WebAuthn ceremony.

The tool callback runs only after that approval. The Decision Record `argsHash` is the kit digest of those arguments. A later call with the same handle and different arguments is rejected, including when the retry also carries an approval flag. The kit would otherwise sign the approval over the new arguments. This wrapper refuses before that. A second success on a spent permit request is rejected.

`draft_status_update` is unchanged. `callDemoTool` can still pass `gatepassDecision` on the same invocation. `tools/call` for a routed tool cannot. The protocol path wants the handle.

## Where this draft and the permit model disagree

The draft says `authorizationContextId` must not be used for the authorization decision, and a retry with no handle is processed normally. This stub stores the permit request under the handle so the later approval can be tied to one argument hash. The grant is still the desk approval plus a fresh comparison of the arguments that arrived. The handle alone does not run the tool.

The draft's task holds the original request, and the client is not supposed to retry it. This stub still rejects a `tools/call` that echoes the handle with different arguments. The Decision Record for a reviewer approval is inside the completed `tasks/get` result, not in a retried `tools/call`.

The draft's third hint asks the client to obtain a new credential: a scope, a Rich Authorization Request ([RFC 9396](https://datatracker.ietf.org/doc/html/rfc9396)), or a single-use token. This stub does not issue a token. The single-use artifact is the exact-arg approval and the Decision Record. The draft's name for that hint is `authorization_remediation`. A hint type named `credential` is not in this commit. Older summaries of the SEP used that word. This note does not.

The draft says a server must not attach the envelope when the operation has already begun. The tool callback does not run on a denial. A denied Decision Record can still be signed for a drifted or refused call, as the gate's record of the refusal. That record is not a partial tool result.

The 16 November 2026 commit says a client must not retry an `undisclosed` call unchanged until it learns the remediation is complete. This stub answers that repeat with the same open request. It does not add a second error for the early retry.

`gatepass_exact_call` is a local `authorization_details` type so the exact arguments have a place to sit. [RFC 9396](https://datatracker.ietf.org/doc/html/rfc9396) requires `type` and leaves the rest to the type. Nothing here registers that type.

The form consent path and the draft SEP-2848 task path have a reviewer command in docs/SEP-2643-2848-PROTOTYPE.md. That note is experimental.
