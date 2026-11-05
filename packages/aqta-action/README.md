# ACTION-v1 map, experimental

5 November 2026. This package maps one verified GatePass decision to a record shaped like [ACTION-v1](https://github.com/Aqta-ai/attestation-spec/blob/main/spec/ACTION-v1.md). Aqta is not a customer, a partner, or a certification. The signature is the synthetic demo auditor key. It is not the key published at `https://api.aqta.ai/v1/attestation/public-key`.

`decisionToAction` calls `verifyDecisionRecord` first. A same-party record does not become `ALLOWED`. `readActionRecord` requires `profile: "action-1"` and a pinned public key. The embedded key alone is not accepted.

## Map

| Decision Record | ACTION-v1 field |
| --- | --- |
| `tool` | `tool` |
| `argsHash`, without the `sha256:` prefix | `args_hash` |
| verified `recorded`, `would_have_sent`, `would_have_closed`, or `executed` | `outcome` `ALLOWED` |
| `denied`, `escalated`, or `revoked` | `outcome` `BLOCKED` |
| `policyId`, `policyVersion`, `playbookId`, `playbookVersion` | `policy_applied`, sorted by UTF-16 code unit |
| `firmId` | `org_id` |
| `agentId` | `agent`. Recorded, not verified. |
| `promptHash` | `intent_hash`, only when `--session` is set and the hash is `sha256:` plus 64 hex characters. Otherwise both `session_id` and `intent_hash` are empty. ACTION-v1 forbids an intent hash without a session. |

`args_hash` is the GatePass exact-arg digest. ACTION-v1 hashes the canonical argument object with its own rules. For the string arguments in the demo those bytes match. Passing `args` checks that `digest(canonical(args))` still equals `argsHash` and refuses the map when it does not.

`action_id` is a deterministic UUID-shaped stand-in derived from the Decision Record id. The version nibble is forced to 4 so the text has a UUID shape. It is not a random UUID and not an id Aqta issued.

## Public vectors

`fixtures/public/` holds three files from the Aqta conformance set. The URLs are in [fixtures/SOURCES.md](fixtures/SOURCES.md). The tests pin the vector key published in that repo's `test-vectors/action/README.md`. A different pin fails. The tampered outcome fails the signature. This is not the full suite, and it is not conformance.

```bash
npm run aqta -- map record.json --out /tmp/action.json
npm run aqta -- map record.json --session sess-demo --out /tmp/action.json
```

The line starts with `Experimental` and says `Sample key. Not Aqta.`
