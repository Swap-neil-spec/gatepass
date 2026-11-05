# Keel Permit map, experimental

5 November 2026. This package maps one verified GatePass Decision Record to and from JSON shaped like a Keel Permit in [draft-munoz-scitt-permit-profile-00](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-00). That draft expires 15 November 2026. It is an Internet-Draft by C. Munoz, Keel API, Inc. This repo did not write it. This package is not an RFC, not a SCITT registration, and not a certification.

`decisionToPermit` calls `verifyDecisionRecord` first. A same-party record, a broken signature, or a hash mismatch does not become `allow`.

## Map

| Decision Record | Permit-shaped field |
| --- | --- |
| `argsHash`, without the `sha256:` prefix | `binding_request_hash` |
| `agentId` | `subject_id`, with `subject_type` `gatepass.agent` |
| verified `recorded`, `would_have_sent`, `would_have_closed`, or `executed` | `decision` `allow` |
| `denied` or `revoked` | `decision` `deny` |
| `escalated` | `decision` `challenge` |
| `policyId`, `policyVersion` | `policy_id`, `policy_version` |
| `tool` | `action_name` |

`subject_type` `gatepass.agent` is a local label. The draft's informative examples use `spiffe`. This map does not invent a SPIFFE URI.

`binding_request_hash` is the GatePass exact-arg digest. The draft defines that field as SHA-256 of canonical wire-body bytes. This package does not re-canonicalize a provider request. The two hashes are the same only when the caller already stored that digest in `argsHash`.

An optional closure copies `binding_request_hash` into `dispatch_request_digest_v1` and sets `binding_version` to `closure_v2`. `provider_response_digest_v1` and `client_response_digest_v1` stay null. There is no dispatch observation here, so a closure is not produced for `deny` or `challenge`.

`fixtures/draft-appendix-a1.json` is the informative example in Appendix A.1 of the draft, kept so the reader can see the shape. It is not a permit Keel issued, and it does not verify against a GatePass record.

## Still stubbed

No COSE_Sign1. No transparency receipt. No Keel wire-body canonicalization. No response-byte digests. The draft says an `allow` with a binding hash needs a paired closure before a verifier accepts it. This map checks that link only when the caller passes a closure.

```bash
npm run keel -- map record.json --out /tmp/permit.json --closure /tmp/closure.json
```

The line starts with `Experimental` and says `Not an RFC`.
