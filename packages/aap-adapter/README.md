# AAP adapter

29 October 2026. This package turns one approved [Agent Approval Protocol](https://agentapprovalprotocol.io/specification/reference/openapi) request into a GatePass Decision Record. withHuman is one provider of that protocol. [withHuman](https://withhuman.ai/blog/introducing-withhuman) is the public introduction. This repo does not call withHuman, and withHuman is not a customer, a partner, or a certification.

GatePass stays the playbook-scoped mandate and the Decision Record. AAP is the ask and the decision. This adapter does not route, escalate, or approve by itself. Boundary permits and records already exist elsewhere. See [docs/BOUNDARY_MAPS.md](../../docs/BOUNDARY_MAPS.md).

The wire contract read for this file is AAP 1.0.0, Apache-2.0, on 29 October 2026. `Decision` there is `status`, `note`, `decided_at`, and `expires_at` when approved. It has no requester and no approver. `context` is runtime information and, in the spec, does not establish identity. The parties come from the mandate file below. That file is GatePass, not AAP.

## Map

| AAP field | GatePass |
| --- | --- |
| `tool` | Decision Record `tool`. The name must match `[a-z0-9_]{2,64}`. |
| `arguments` | `argsHash` and `actionHash`. The words are not copied. |
| `arguments.caseRef` | `caseRef`. Required here because a GatePass receipt names a case. AAP itself does not. |
| `decision.status: approved` | A person-approved receipt. `send` becomes `would_have_sent`. `close` becomes `would_have_closed`. |
| `decision.decided_at` | The approval time. A trailing `Z` is enough. The record stores milliseconds. |
| `decision.expires_at` | Checked when the record is issued. It is not a field on the Decision Record. |
| `id` | Used to name `dr_…`. The UUID is not a separate field. |

`server`, `agent_reasoning`, `context`, `timeout`, `deadline_at`, `note`, and `consumption` are not copied onto the record. `note` does not change what was approved.

| Mandate field | GatePass |
| --- | --- |
| `requesterId` | `agentId`. This is the requester. |
| `approverId`, `approverLabel` | The approver. |
| `namespaceId`, `profileId`, `playbookId`, `playbookVersion` | The desk and the playbook. |
| `firmId`, `firmLabel`, `agentRole`, `agentVersion` | The synthetic firm and the agent seat. |
| `modelVersion`, `promptHash`, `outputHash` | Optional. Omitted means null. Designed to support recordkeeping. Not a certification. |

If `requesterId` and `approverId` are the same string, the file is still signed and `gatepass verify` returns `same_party`. The command exits 1. A matching signature does not make that approval valid.

`presence` on the record is `software`. AAP has no passkey field. This adapter does not run WebAuthn, and it does not write `passkey_stub`.

## Run

From the repo root. The signer is the public synthetic demo key. The record is synthetic. Nothing is sent. There is no network call.

```bash
npm run aap -- record packages/aap-adapter/fixtures/approved-request.json \
  --mandate packages/aap-adapter/fixtures/mandate.json \
  --out /tmp/gatepass-aap.json
npm run gatepass -- verify /tmp/gatepass-aap.json
```

The verify line starts with `Verified`. Change one byte of the file and the same command says `Invalid`.

Same party, still synthetic Demo BD:

```bash
npm run aap -- record packages/aap-adapter/fixtures/approved-request.json \
  --mandate packages/aap-adapter/fixtures/same-party-mandate.json \
  --out /tmp/gatepass-aap-same.json
npm run gatepass -- verify /tmp/gatepass-aap-same.json
```

That exits 1 and prints `Rejected` and `same_party`.

`--policy` defaults to the synthetic tier policy. `--now` defaults to ten seconds after `decided_at`, which is inside the sample window.

## Out of scope

- No `POST /v1/requests`, no instance credential, no Idempotency-Key, no webhook, no Standard Webhooks secret.
- No approval routing, no escalation, no AI approver, no queue.
- No check that an approval was consumed once. `consumption`, if present, is only shape-checked.
- No provider signature. AAP's public decision object is not signed in the schema this file follows.
- No hosted URL. The verify page, when you open the JSON there, is still local until a host exists.
- Denied, expired, cancelled, and pending requests do not become a Decision Record.

`readApprovalRequest` in the kit, the object with `withHuman: true`, is an older challenge shape. It is not this protocol.
