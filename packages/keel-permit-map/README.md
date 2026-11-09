# Keel Permit map, experimental

9 November 2026. This package is an experimental map to [draft-munoz-scitt-permit-profile-01](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-01), published 18 July 2026. It supersedes draft-munoz-scitt-permit-profile-00. The draft is by C. Munoz, Keel API, Inc. This repo did not write it. This package is not an RFC, not a SCITT registration, and not a certification.

`decisionToPermit` calls `verifyDecisionRecord` first. A same-party record, a broken signature, or a hash mismatch does not become `allow`.

## What -01 adds

The abstract adds authorization-lineage vocabulary. A Verifier can determine whether the authority conveyed by a child Permit is equal to or narrower than the authority conveyed by its parent. The draft calls that property attenuation. The inputs it names are a signed or chain-committed Authority Representation and a declared Comparator Profile. The Permit remains an evidence artifact. The draft says this is not a delegation or policy protocol.

This package uses that vocabulary for one GatePass case. The parent is a playbook-scoped mandate. The child is one single-use exact-arg permit. Ops revoke the parent by marking that mandate revoked. A revoked parent does not verify as attenuated.

## What -01 does not name

These are gaps in the draft text. This package does not guess draft field names for them. The keys below are local. They sit in `decision_details`, which Section 2 allows as implementation-defined metadata. They are not a claim that the draft defined them.

- Section 2 requires a parent Permit identifier on a child Permit. Appendix A.1 has no parent field, and the draft never names the JSON key. This map stores it at `decision_details.gatepass_authority_lineage.parent_permit_id`.
- Authority Representation has no JSON schema here. Appendix B issue 10 leaves a JSON profile open. The object at `authority_representation` belongs to the local comparator `gatepass.playbook-exact-arg.v1`.
- Comparator Profile identifiers are not registered. Appendix B issue 9 leaves that open. `gatepass.playbook-exact-arg.v1` is local.
- Section 3.6 requires a stable failure code and says a later revision may define a claim registry. Appendix B issue 11 says the failure-code taxonomy is still outside this draft. The codes in this package are local.
- The draft does not say that revoking a parent invalidates a child. This map reports `parent_revoked` when the parent `decision_details.revoke_status` is `revoked` or the parent `reason` is `gatepass-revoked`. That follows Section 8.8: if the parent authority is not usable, do not report attenuation.
- Section 3.7 says the child must cryptographically identify its parent and that the Authority Representation must be signed or chain-committed. The draft does not say whether that identification is a hash, a COSE header, or a log index. This map stores the parent id and the SHA-256 of the parent Authority Representation. `signed_or_chain_committed` is false. There is no COSE_Sign1 and no SCITT Receipt. A Verifier that stops at that MUST would not report attenuation. The boolean `attenuated` is the local comparator result on the JSON in front of it.
- Section 3.7 says a JSON Authority Representation SHOULD be canonicalized with RFC 8785 before hashing. This package hashes `canonical()` from `@gatepass/kit`: sorted keys, `JSON.stringify`, UTF-8. That is the JCS-inspired serializer the draft describes for older binding versions. It is not a strict RFC 8785 library. The objects hashed here contain only strings, non-negative safe integers, null, and arrays of those. Any other JSON type is rejected before the hash. This is not a claim of byte-equivalence with RFC 8785 for other inputs.
- `binding_request_hash` is defined as a SHA-256 of canonical wire-body bytes. The draft does not say a parent with no single request may leave it null. The playbook mandate uses null so it is not read as one authorized request. Section 3.2 requires a Closure Record for `allow` with a non-null binding. A null binding does not produce a closure.
- Appendix A shows one `action_name`. A playbook mandate covers the tool list in the Authority Representation. This map sets `action_name` to null on the mandate rather than picking one tool.
- `project_id` appears in Appendix A.1. The draft does not give that key normative text. This map still does not emit it. Appendix B issue 11 says the field-level Permit schema is still provisional reference material, not this draft. This package does not copy field names out of that external document.
- Section 3.7 says independent attenuation covers only the fields the Comparator Profile publishes. The list in the next section is the full set this comparator enforces. There is no second, wider set hidden in the issuer.

The Appendix A.1 example is unchanged from -00. `readPermitShape` still reads it. This package emits -01 only. It does not keep a -00 writer.

## Comparator `gatepass.playbook-exact-arg.v1`

`max_amount` null means this authority names no amount. It does not mean unlimited. `destinations` empty means no destination is named. `use` `mandate` is the playbook parent. `use` `once` is one exact-arg child. The kit playbook file has tools, risk, and scope. It has no amount and no destination. Those two fields exist only on this representation.

The comparator does not open `binding_request_hash`. Amount and destination are the values declared on the representation. `decisionToPermit` copies `args.amount` and `args.destination` only when `args` is passed and `verifyDecisionRecord` accepts them. A missing `amount` becomes null. A missing `destination` becomes an empty list. That declaration is narrower than a mandate that names a cap and a destination list. It is not a parse of the hash preimage.

| Field | Equal or narrower when |
| --- | --- |
| `playbook_id`, `playbook_version` | The strings are equal. |
| `tools` | Every child tool is in the parent list. |
| `max_amount` | The child is null, or both are integers and the child is less than or equal to the parent. A child integer with a parent null is wider. |
| `destinations` | Every child destination is in the parent list. |
| `use` | The child is `once` under a parent `mandate` or `once`. A child `mandate` under a parent `once` is wider. |
| `binding_request_hash` | The parent is null and the child is 64 lowercase hex characters, or both are the same digest. A different digest, or a child null under a parent digest, is wider. |

Tokens for tools and destinations are lowercase letters, digits, and underscores, 2 to 64 characters. `max_amount` is a non-negative safe integer. The comparator compares that integer. It does not convert units. Arrays on the wire are already sorted and unique. This comparator does not read the policy effect table. An amount counts on any tool.

A child decision other than `allow` adds `child_not_allow`. The draft does not require that extra gate. This map does not report attenuated authority to act for `deny` or `challenge`.

Local codes, in the order the checker pushes them: `evidence_insufficient`, `parent_missing`, `authority_hash`, `comparator_mismatch`, `parent_binding`, `binding_mismatch`, `parent_revoked`, `parent_unusable`, `child_not_allow`, `playbook_mismatch`, `tool_wider`, `amount_wider`, `destination_wider`, `use_wider`, `binding_wider`.

## Map

| Decision Record | Permit-shaped field |
| --- | --- |
| `argsHash`, without the `sha256:` prefix | `binding_request_hash` |
| `agentId` | `subject_id`, with `subject_type` `gatepass.agent` |
| verified `recorded`, `would_have_sent`, `would_have_closed`, or `executed` | `decision` `allow` |
| `denied` or `revoked` | `decision` `deny` |
| `escalated` | `decision` `challenge` |
| `policyId`, `policyVersion` | `policy_id`, `policy_version` |
| `tool` | `action_name`, and the only entry in the child tool list |
| playbook file, plus a caller-supplied integer cap and destination list | parent mandate, `subject_type` `gatepass.playbook`, `use` `mandate` |

`subject_type` `gatepass.agent` and `gatepass.playbook` are local labels. The draft's informative examples use `spiffe`. This map does not invent a SPIFFE URI.

`binding_request_hash` on a child is the GatePass exact-arg digest. The draft defines that field as SHA-256 of canonical wire-body bytes. This package does not re-canonicalize a provider request. The two hashes are the same only when the caller already stored that digest in `argsHash`.

An optional closure copies `binding_request_hash` into `dispatch_request_digest_v1` and sets `binding_version` to `closure_v2`. `provider_response_digest_v1` and `client_response_digest_v1` stay null. There is no dispatch observation here, so a closure is not produced for `deny`, `challenge`, or a null binding.

`fixtures/draft-appendix-a1.json` is the informative example in Appendix A.1 of -01. It is not a permit Keel issued, and it does not verify against a GatePass record. `fixtures/playbook-mandate.json` is the Demo BD playbook as a parent mandate, with cap `25000` and destinations `clearing` and `client_of_record`. `fixtures/playbook-mandate-revoked.json` is the same authority with the mandate revoked. The child fixtures are one exact-arg permit and three wider claims: tool `refund_order`, amount `25001`, destination `external_wire`.

## Still stubbed

No COSE_Sign1. No transparency receipt. No signed Authority Representation. No Keel wire-body canonicalization. No response-byte digests. The draft says an `allow` with a binding hash needs a paired closure before a verifier accepts it. This map checks that link only when the caller passes a closure.

```bash
npm run keel -- map record.json --out /tmp/permit.json --closure /tmp/closure.json --parent /tmp/mandate.json
npm run keel -- attenuate /tmp/permit.json --parent /tmp/mandate.json
```

The line starts with `Experimental map to draft-munoz-scitt-permit-profile-01` and says `Not an RFC`.
