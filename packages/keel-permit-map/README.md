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
- draft-munoz-scitt-permit-profile-01 does not say that revoking a parent invalidates a child. Cascade revocation is already specified in other drafts. See Attenuation across drafts. This map's `parent_revoked` code is the local playbook comparator looking at the immediate parent when `decision_details.revoke_status` is `revoked` or the parent `reason` is `gatepass-revoked`. That follows Section 8.8 of the Keel draft: if the parent authority is not usable, do not report attenuation. It is not a claim that GatePass invented cascade revocation.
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

## Attenuation across drafts

Attenuation and cascade revocation are already specified in public IETF individual drafts. This package does not originate them, and it did not invent offline receipts. Asqav and AER-1 already publish cross-format receipt checks. This checker is not the only one. It is an experimental independent comparator for [draft-hulea-wimse-agent-mandate-01](https://datatracker.ietf.org/doc/html/draft-hulea-wimse-agent-mandate-01), [draft-nelson-agent-delegation-receipts-11](https://datatracker.ietf.org/doc/html/draft-nelson-agent-delegation-receipts-11), and [draft-hamr-oauth-agent-delegation-04](https://datatracker.ietf.org/doc/html/draft-hamr-oauth-agent-delegation-04) semantics. It is not an RFC. It does not check JWS, COSE, Token Status Lists, or a revocation registry. `signatures_checked` is false.

[draft-hulea-wimse-agent-mandate-01](https://datatracker.ietf.org/doc/html/draft-hulea-wimse-agent-mandate-01) (C. Hulea, published 1 November 2026) Section 4.7 and Table 2 define attenuation for `eq`, `in`, `max`, `min`, `window`, `sum_max`, and `cosign_above`. An equal value is at least as strict. Section 4.8 requires `max_depth` on a sub-delegated mandate to be at most the parent's `max_depth` minus 1. The default `max_depth` is 0, which permits no further sub-delegation. Section 9.3 step 7 records `revoked` when a mandate's status value is INVALID. Ancestors are required evidence, so a revoked ancestor makes the validation outcome invalid. That draft does not use the code `ANCESTOR_REVOKED`.

[draft-nelson-agent-delegation-receipts-11](https://datatracker.ietf.org/doc/html/draft-nelson-agent-delegation-receipts-11) (R. Nelson, published 9 October 2026) Section 8.5 requires a strict proper subset on literal `operation::resource` keys: every child key must appear in the parent, the child must have strictly fewer `allowedActions` entries, and every parent `deniedActions` entry must be carried. Equal scope is rejected. Section 8.6 counts depth by walking parent links. The default maximum is 3, and the example chain holds only depths 0, 1, and 2. Section 9.3 walks every ancestor and denies with `ANCESTOR_REVOKED` when any ancestor is revoked.

[draft-hamr-oauth-agent-delegation-04](https://datatracker.ietf.org/doc/html/draft-hamr-oauth-agent-delegation-04) (A. Hassan, published 15 November 2026) Section 6 compares scope by exact set containment. An equal set is contained. Section 7 requires that containment, floor non-relaxation, and expiry non-extension on every adjacent pair, and a configured maximum chain length counted here as links. Section 8 ranks `actionClass` as r < w < x and compares `rBudget`, `wBudget`, and `xBudget` as maxima. Section 10.2 keeps the spent count in the verifier, not in the link. Section 17 defines no revocation. The local name is `gatepass.local.hamr-oauth-agent-delegation-04`.

The permit JSON keeps `gatepass.playbook-exact-arg.v1` as its lineage comparator. The draft profiles are separate evaluators over that same JSON. Their names are local: `gatepass.local.hulea-wimse-agent-mandate-01`, `gatepass.local.nelson-agent-delegation-receipts-11`, and `gatepass.local.hamr-oauth-agent-delegation-04`.

Any mapping from GatePass playbook fields onto draft fields lives in `decision_details.gatepass_local_draft_view` or in the projection below. Those keys are not draft wire fields.

| GatePass field | Local projection |
| --- | --- |
| `tools` | Hulea `actions`. Nelson keys `use::<playbook_id>/<tool>`, one entry per tool. |
| `destinations` | Hulea `locations`. An empty list is present and empty, so it is a subset. Nelson does not read destinations. |
| `max_amount` | A hulea `max` constraint on `/amount`, decimal string, only when the integer is present. Null is not 0 and not unlimited. Nelson does not read amounts. Section 8.5 does not treat a tighter number as narrowing. |
| `playbook_id`, `playbook_version` | Hulea members that must be identical. They are also inside the nelson resource key. |
| `use`, `binding_request_hash` | Not projected. The playbook profile still checks them. Projecting them as identical hulea members would fail every exact-arg child, because `use` changes from `mandate` to `once` and the binding changes from null to a digest. |
| omitted `max_depth` | 0, the hulea-01 default. `gatepass_local_draft_view.max_depth` overrides it. `use: once` does not get a different default. |
| `constraints` | Table 2 predicates. `window` has no `ptr`. Amounts are decimal strings. `sum_max` also has `budget` and `period`. A parent predicate outside that list fails hulea attenuation, because the draft says no child constraint is at least as strict as an unsupported predicate. |
| `denied_actions` | Nelson carry list, compared as `operation::resource` keys. Hulea has no `deniedActions` member. This checker does not translate a denial into a hulea constraint. |
| `time_window` | Nelson `timeWindow` (`start` and `end`, UTC timestamps with milliseconds). It is not converted into a hulea `window` constraint or a hamr expiry. Hulea `window` stays integer `nbf` and `exp`. If only one side has `time_window`, nelson reports `window_unpaired`. If neither side has it, the checker does not invent one from `created_at`. |
| omitted `scope` | Hamr capability strings. Each `tools` entry is one opaque string. Prefixes are not containment (Section 6). An explicit `scope` array replaces that projection. |
| `expires_at` | Hamr expiry, Unix seconds. Absent on every link means this permit is not claiming a hamr expiry, and rule 3 is not applied. If any link has it, a link without it is `expiry_missing` (Section 11 item 3). A later child is `expiry_extended` (Section 7 rule 3). It is not a hulea `window` and not a nelson `timeWindow`. |
| `floors` | Hamr Section 8 axes only. An unknown name is `unknown_axis`. A parent axis the child leaves out is `floor_omitted`. `P<n>Y` is `n` times 365 days (Section 8.1). `1Y` and `365D` are equal. |
| `max_chain_links` | Verifier configuration on the leaf view, not a floor. Section 7 requires a configured maximum and publishes none, so an omitted cap is not applied and is not a claim that the MUST is met. A chain with more links than the cap returns only `chain_depth_exceeded` (Section 13 step 2, before content). |
| `revoke_status` for hamr | Not a hamr failure. Section 17 says this profile defines no revocation. |
| `revoke_status: revoked` or reason `gatepass-revoked` | The only revocation input. Hulea reports `revoked` for any revoked mandate in the walked chain. Nelson reports `receipt_revoked` for the leaf and `ANCESTOR_REVOKED` for any revoked ancestor. There is no Status List Token and no registry. An active flag is not `status_unavailable`. |

Each permit's `authority_hash` is checked against its representation. That is a local integrity check, not a signature check. No hulea Validation Profile is supplied, so this checker does not apply `max_chain_length`, `max_period`, or `status_required`.

Two draft sentences needed a local reading. Nelson Section 8.6 says issuance rejects depth >= maxDepth, and also says verifiers deny when depth exceeds the maximum. The same section's example allows only depths 0, 1, and 2 under the default of 3, so this checker rejects walked depth >= 3. Section 8.5 says both that the comparison is on literal keys and that every `deniedActions` entry must be present. This checker compares denial keys and does not compare constraint objects on those entries. A missing ancestor is `chain_broken` for hulea (that draft's code) and `ancestor_unresolved` for nelson (Section 9.3 does not name a code for an unresolvable parent). Both fail closed.

The profiles disagree on this chain in these cases. `attenuated true` means that profile reported no error.

| Case | playbook | hulea-01 | nelson-11 | hamr-04 |
| --- | --- | --- | --- | --- |
| Equal tools, amount, and destinations, with explicit depth room | true | true | false, `not_strictly_narrower` | true |
| Same tools, lower `max_amount`, explicit depth room | true | true | false, `not_strictly_narrower` | true |
| Fewer tools, `max_amount` null, omitted depth | true | false, `depth_exceeded` and `local.constraint_missing` | true | true |
| Fewer tools, amount above the parent cap, or a destination outside the parent list | false | false | true | true |
| Fewer tools, equal cap, omitted `max_depth` | true | false, `depth_exceeded` | true | true |
| Child drops a parent `denied_actions` entry | true | true | false, `denied_action_dropped` | true |
| Active middle, revoked root | true | false, `revoked` | false, `ANCESTOR_REVOKED` | true |
| Wider nelson `time_window` only | true | true | false, `window_wider` | true |
| Four permits, depths 0 through 3, hulea `max_depth` 3, 2, 1, 0 | true | true | false, `CHAIN_DEPTH_EXCEEDED` | true, until `max_chain_links` is set lower than 4 |
| Fewer tools, `tenureMin` loosened from `P1Y` to `P364D` | true | true | true | false, `floor_loosened` |
| Fewer tools, child `expires_at` later than the parent | true | true | true | false, `expiry_extended` |
| Equal tools, `actionClass` raised from `w` to `x` | true | true | false, `not_strictly_narrower` | false, `action_class_raised` |
| Tool `draft` under parent scope `draft_status` | true | true | true | false, `scope_wider` |

A revoked middle ancestor fails the playbook profile, hulea-01, and nelson-11. The codes differ: `parent_revoked`, `revoked`, and `ANCESTOR_REVOKED`. Hamr-04 does not fail that chain when the tool scope is a subset, because Section 17 defines no revocation. The playbook profile does not walk past the immediate parent.

## Still stubbed

No COSE_Sign1. No transparency receipt. No signed Authority Representation. No Keel wire-body canonicalization. No response-byte digests. The draft says an `allow` with a binding hash needs a paired closure before a verifier accepts it. This map checks that link only when the caller passes a closure.

```bash
npm run keel -- map record.json --out /tmp/permit.json --closure /tmp/closure.json --parent /tmp/mandate.json
npm run keel -- attenuate /tmp/permit.json --parent /tmp/mandate.json --ancestor /tmp/root.json
```

The first line starts with `Experimental map to draft-munoz-scitt-permit-profile-01` and says `Not an RFC`. The second line is the experimental independent comparator sentence for the three drafts above. Then one verdict line per profile.
