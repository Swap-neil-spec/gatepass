# Implementation report

19 November 2026. Local draft. This file was not submitted to the IETF, not posted to a mailing list, and not published as an RFC. The shape follows RFC 7942 and the informational report [draft-davliatshin-oauth-attenuation-chains-report-00](https://datatracker.ietf.org/doc/html/draft-davliatshin-oauth-attenuation-chains-report-00). It records one local experiment. It is not a catalog of implementations and not an endorsement.

The texts read for this note are:

- [draft-hulea-wimse-agent-mandate-01](https://www.ietf.org/archive/id/draft-hulea-wimse-agent-mandate-01.txt), Sections 4.2 (`max_depth`, default 0), 4.7, Table 2, 4.8, and 9.3.
- [draft-nelson-agent-delegation-receipts-11](https://www.ietf.org/archive/id/draft-nelson-agent-delegation-receipts-11.txt), Sections 4.5, 8.5, 8.6, and 9.3.
- [draft-hamr-oauth-agent-delegation-04](https://www.ietf.org/archive/id/draft-hamr-oauth-agent-delegation-04.txt), Sections 4, 5, 6, 7, 8, 8.1, 9.1, 9.2, 10.1, 10.2, 10.3, 11, 13, and 17.
- draft-davliatshin-oauth-attenuation-chains-report-00, Section 1. That report covers AAT-01, AAT-02, and asor-02. It says a delegation header over HTTP message signatures, and an issuer-per-hop chain anchored in a trust registry, are outside that report. Hamr-04 is the delegation-header profile (its Section 4). This note covers hamr-04. Davliatshin does not.

## 1. What was done

`@gatepass/keel-permit-map` keeps `gatepass.playbook-exact-arg.v1` and evaluates the same permit JSON under three local profiles:

- `gatepass.local.hulea-wimse-agent-mandate-01`
- `gatepass.local.nelson-agent-delegation-receipts-11`
- `gatepass.local.hamr-oauth-agent-delegation-04`

`signatures_checked` is false on every verdict. The profiles are diagnostic. They return distinct error codes. That already diverges from hamr-04 Section 13 and Section 17, which require one uniform rejection outcome.

`gatepass-verify conformance` is an opt-in harness. It can fetch the Asqav conformance vectors and the AER-1 corpus when their licenses check out, run each vector through the existing verifier, and print pass, mismatch, unsupported, or license-unclear. Unsupported is not a pass. The bytes are not committed.

## 2. What was not done

No Agent-Delegation header (hamr-04 Section 4). No RFC 9421 signature (Sections 5 and 13, steps 3 to 5). No signature over the exact presented bytes (Section 11). No nonce echo (Section 13 step 8). No published issuer floor and no delegator-authority check beyond rejecting an axis name that is not in Section 8 (Section 13 step 7). No signed menu (Sections 9.3 and 9.4). No chain identifier derived from the root signature, and no shared count store (Sections 10.3 and 10.4). The optional spent count is an argument beside the chain. It is never read from a link field (Section 10.2).

No JWS, COSE, Token Status List, or revocation registry for the hulea-01 or nelson-11 profiles. Hulea-01 Section 9.3 steps that need a Validation Profile (`max_chain_length`, `max_period`, `status_required`) are not applied. Nelson-11 `revocationRequired` and the consumption store in Section 9.5 are not applied.

No claim that this repository is the only cross-format verifier. Asqav publishes a verifier and a 118-vector corpus. AER-1 publishes a 143-vector corpus. This harness does not implement those formats. The run below says so.

No customers, no deployment, no package publish, no hosted URL.

## 3. What each profile checks

### 3.1. hulea-01

Section 4.7 and Table 2: `eq`, `in`, `max`, `min`, `window`, `sum_max`, and `cosign_above`. An equal value is at least as strict. A predicate outside that list fails attenuation, because the draft says no child constraint is at least as strict as an unsupported predicate. Section 4.8: `max_depth` on a sub-delegated mandate is at most the parent's `max_depth` minus 1, and `exp` is not later than the parent's. Section 4.2: omitted `max_depth` stays 0. Section 9.3 step 7: a status value INVALID is `revoked`. This checker treats a GatePass revoked flag as that outcome for any walked ancestor. The draft's code is `revoked`, not `ANCESTOR_REVOKED`. A missing ancestor is `chain_broken` (Section 9.3 step 1).

### 3.2. nelson-11

Section 8.5: literal `operation::resource` keys, every child key present in the parent, strictly fewer `allowedActions` entries, and every parent `deniedActions` entry carried. Equal scope is rejected. Wildcards are not expanded. Section 8.6: the root is depth 0, the default maximum is 3, and a walked depth greater than or equal to 3 is `CHAIN_DEPTH_EXCEEDED`. The same section says issuance rejects depth >= maxDepth and also says verifiers deny when depth exceeds the maximum. The example chain holds only depths 0, 1, and 2, so this checker uses >= 3. Section 9.3: a revoked ancestor is `ANCESTOR_REVOKED`. A missing ancestor has no code in that section. This checker uses `ancestor_unresolved` and fails closed.

### 3.3. hamr-04

Section 6: scope is a set of opaque strings. Containment is octet identity. There is no prefix match, no case folding, and no Unicode normalisation. The empty set is contained in every scope. An equal set is contained. When `scope` is omitted, each playbook tool name is one opaque string. An explicit `scope` replaces that projection. Amounts and destinations are not capabilities.

Section 7 rule 1 is that containment. Rule 2 is floor non-relaxation on the Section 8 axes. Rule 3 is expiry non-extension. A parent axis the child omits is `floor_omitted`. A larger `tenureMin`, `credentialAgeMin`, or `ageMin` is tighter. A smaller `rBudget`, `wBudget`, or `xBudget` is tighter (Section 10.1). `actionClass` ranks r < w < x (Section 9.1). `classSource` ranks method < declared (Section 9.2). `subjectClass` must be equal. Section 8.1: `P<n>D` or `P<n>Y`, and 1Y is 365D. `P1M` is rejected.

Section 7 also requires a configured maximum chain length and does not publish a number. This checker counts links (Section 13 step 2 says "number of links") and rejects only when that count is greater than `max_chain_links`. The over-cap result is `chain_depth_exceeded` alone, before other content errors. An omitted cap is not filled in.

Section 11 item 3 says a missing or non-numeric expiry is already expired. This checker applies that only once any link in the chain carries `expires_at`. A permit that never projects an expiry is not treated as a hamr credential. Section 13 step 9: an expiry has passed when the clock is greater than `expires_at`. The instant itself is still valid. That boundary is a local reading. The sentence "has passed" does not say it.

Section 17: this profile defines no revocation. A revoked GatePass flag does not fail the hamr profile.

Section 10.2: a request is admitted only when its class is within the leaf `actionClass` and, where that class has a budget, the verifier-held spent count is still below the limit. `hamrRequest` supplies the class and the count. Without it, step 11 is not run.

## 4. Where the three drafts disagree

`true` means that profile returned no error. The playbook column is `gatepass.playbook-exact-arg.v1`.

| Case | playbook | hulea-01 | nelson-11 | hamr-04 |
| --- | --- | --- | --- | --- |
| Equal tools, with room in `max_depth` | true | true | false, `not_strictly_narrower` | true |
| Same tools, lower amount | true | true | false, `not_strictly_narrower` | true |
| Fewer tools, amount above the parent cap, or a destination outside the parent list | false | false | true | true |
| Dropped `denied_actions` entry | true | true | false, `denied_action_dropped` | true |
| Revoked middle ancestor, narrower tools | false, `parent_revoked` | false, `revoked` | false, `ANCESTOR_REVOKED` | true |
| `tenureMin` from `P1Y` to `P364D`, fewer tools | true | true | true | false, `floor_loosened` |
| Child expiry later than the parent, fewer tools | true | true | true | false, `expiry_extended` |
| `actionClass` from `w` to `x`, equal tools | true | true | false, `not_strictly_narrower` | false, `action_class_raised` |
| Four links, hulea `max_depth` 3, 2, 1, 0, no hamr cap | true | true | false, `CHAIN_DEPTH_EXCEEDED` | true |
| Same four links with `max_chain_links` 3 | true | true | false, `CHAIN_DEPTH_EXCEEDED` | false, `chain_depth_exceeded` only |
| Child scope `draft` under parent scope `draft_status` | true | true | true | false, `scope_wider` |

The three sharpest splits:

1. Equal scope. Hulea-01 Section 4.7 and Table 2 treat an equal constraint as attenuated. Nelson-11 Section 8.5 rejects equal scope: the child must have strictly fewer `allowedActions` entries. Hamr-04 Section 6 is set containment, so an equal set is contained.
2. Revocation. Hulea-01 Section 9.3 step 7 records `revoked` for an INVALID status, and this checker walks every ancestor. Nelson-11 Section 9.3 denies descendants with `ANCESTOR_REVOKED`. Hamr-04 Section 17 says the profile defines no revocation. The only mitigation it names is a short expiry.
3. Which fields narrow. Hulea-01 narrows permissions, locations, and Table 2 constraints, and it decrements `max_depth` (default 0). Nelson-11 narrows literal `operation::resource` keys and carries denials. A tighter amount is not narrowing under Section 8.5. Hamr-04 narrows an opaque scope, Section 8 floors (including r < w < x and the three budgets), and expiry. It does not read amounts, destinations, or denials. A tool prefix is not a parent capability (Section 6). Depth is a configured link cap with no default, checked before content (Section 13 step 2). Nelson-11's default is 3 and is counted as walked depth (Section 8.6).

## 5. Open points in the texts

- Hamr-04 Section 7 says "length" and Section 13 step 2 says "number of links". This checker counts links. A parent plus a child is two links. The draft publishes no default maximum. Leaving the cap unset does not satisfy the MUST. It avoids inventing one.
- Hamr-04 Section 8 says an axis that no link constrains inherits the issuer's published floor. This checker has no published floor. An axis omitted on every link stays unconstrained. That is a gap, not a published floor.
- Hamr-04 Section 13 step 9 does not say whether the expiry instant is still valid. This checker treats `now == expires_at` as not yet passed.
- Hamr-04 Section 11 item 3 says a missing expiry is already expired. Applying that to every GatePass permit would fail every fixture, because those permits are not hamr credentials. The rule runs only when some link projects `expires_at`.
- Hamr-04 Sections 13 and 17 require a uniform rejection. These profiles do not. They are for an operator reading a fixture, not for an unauthenticated admission oracle.
- Nelson-11 Section 8.6 uses both ">= maxDepth" and "exceeds the maximum". The kept reading is walked depth >= 3. Section 8.5 compares literal keys and also says every `deniedActions` entry must be present. Constraint objects on those entries are not compared.
- Hulea-01 Section 4.7 rule 6 says the child constraint has the same `ptr`. Table 2's `window` row has no `ptr`. This checker compares `window` without a pointer, as Table 2 describes.
- draft-davliatshin-oauth-attenuation-chains-report-00 Section 1 leaves the delegation-header draft out of scope. This note does not extend that report, and it was not sent to its author.

## 6. Corpus run

19 November 2026, local, after `node scripts/fetch-corpus.mjs` in `gatepass-verify/`. Asqav `conformance/NOTICE` named Apache-2.0 for `verifier/conformance-vectors/`. The AER-1 `LICENSE` beside `base_url` was the MIT grant. Both checks passed, so the bytes were fetched into a gitignored cache and not committed. Every vector was passed to `verify()`. Auto-detect refused each one (`format was not recognized`). None was counted as a pass. There was no mismatch.

| corpus | format | items | pass | mismatch | unsupported | license unclear |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| asqav | asqav-native | 67 | 0 | 0 | 67 | 0 |
| asqav | aerf | 14 | 0 | 0 | 14 | 0 |
| asqav | acta | 9 | 0 | 0 | 9 | 0 |
| asqav | agentreceipts | 15 | 0 | 0 | 15 | 0 |
| asqav | authproof | 3 | 0 | 0 | 3 | 0 |
| asqav | pipelock-evidence-v2 | 2 | 0 | 0 | 2 | 0 |
| asqav | w3c-vc | 8 | 0 | 0 | 8 | 0 |
| aer1 | aer1 | 143 | 0 | 0 | 143 | 0 |
| total |  | 261 | 0 | 0 | 261 | 0 |

The Asqav manifest length was 118, matching the corpus index. The AER-1 index `vector_count` was 143, and the harness classified 143 items. No receipt file was missing. Formats this command does implement (`keel-permit`, `haps`, `action-v1`, `afr`) do not appear in either corpus. The command's own fixtures for those four formats are a separate suite. They are not this table.

## 7. Implementation status

This section follows RFC 7942. Remove it if this note is ever recast as an RFC. It will not be, from this file: it was not submitted.

Organization: none. A local experiment in this repository.

Name: GatePass keel draft profiles and `gatepass-verify` conformance.

Description: Experimental comparators for hulea-01, nelson-11, and hamr-04 attenuation over playbook permit JSON, plus an opt-in corpus runner for formats the receipt verifier does not implement.

Level of maturity: research prototype. Not a product, not a certification, not a relying-party gate.

Coverage: the chain comparisons in Section 3. Not the wire formats, not signatures, not the hamr admission procedure end to end.

Version compatibility: draft-hulea-wimse-agent-mandate-01, draft-nelson-agent-delegation-receipts-11, draft-hamr-oauth-agent-delegation-04.

Licensing: the permit-map package in this repository is MIT. The `gatepass-verify` package is Apache-2.0. The corpora stay under their own notices and were not copied into the tree.

Implementation experience: the three profiles disagree on the fixture chains in Section 4. The corpus run in Section 6 classified 261 vectors as unsupported and zero as pass. That is the result the harness is supposed to print when the bytes are not one of the four implemented receipt formats.

Contact: this repository. No message was sent to the authors of the drafts or to an IETF list.

## 8. AER-1 bridge, later local run

23 November 2026. This section does not replace Section 6. That run passed every AER-1 vector to `gatepass-verify`, which does not implement the format, and counted 143 unsupported. That command still does that.

`@gatepass/aer1` is a separate checker. `npm run aer1-corpus` fetched kit 1.5.7, confirmed the evaluated-set digest `sha256:60bf73f325793e16843370cfa24903bb0d017525cb297e42bebc35857e2db0d2`, and classified 146 checks: 146 pass, 0 skip, 0 mismatch. The table and the limits are [AER1.md](AER1.md). The bytes were not committed. This is not the reference runner and not a certification.
