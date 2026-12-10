# Boundary maps, experimental

9 November 2026. Exact-argument binding is already shipping outside this repo. These notes say what GatePass composes with. They are not customers, partners, or certifications.

| Layer | What it is | Where to read it |
| --- | --- | --- |
| HAPS | Presence. A provider asserts that a person approved one action. | [HAPS.md](HAPS.md), [github.com/iProov/HAPS](https://github.com/iProov/HAPS) |
| AAP / withHuman | The ask and the routing decision. The public decision has no requester and no approver. | [packages/aap-adapter/README.md](../packages/aap-adapter/README.md), [withHuman](https://withhuman.ai/blog/introducing-withhuman) |
| Keel Permit | A Pre-Execution Authorization Record. `binding_request_hash` commits to the request. A Closure Record commits to what was dispatched. Draft -01 adds authorization-lineage vocabulary: a Verifier can determine whether a child Permit's authority is equal to or narrower than its parent's (attenuation), given a signed or chain-committed Authority Representation and a declared Comparator Profile. The Permit stays an evidence artifact. It is not a delegation or policy protocol. | [draft-munoz-scitt-permit-profile-01](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-01), published 18 July 2026. It supersedes -00. |
| Kihan | Exact-operation execution permits with tool-side verification. The 5 November 2026 release says the executing tool verifies the permit before acting. | [Kihan, 5 November 2026](https://kihan.ai/press/kihan-launches-constitutional-computing/) |
| Aqta ACTION-v1 | A signed `ALLOWED` or `BLOCKED` record with `args_hash`, checked offline. | [ACTION-v1](https://github.com/Aqta-ai/attestation-spec/blob/main/spec/ACTION-v1.md) |
| AGT ADR 0030 | Approval bound to `action_digest`. The runtime fails closed. | [ADR 0030](https://microsoft.github.io/agent-governance-toolkit/adr/0030-action-bound-approval-protocol/) |
| Project AIR | Containment. A sensitive tool call halts until an Auth0 or passkey step-up. | [vindicara-inc/projectair](https://github.com/vindicara-inc/projectair) |
| GreenboardGo2.0 | A BD/RIA compliance AI harness. The 26 October 2026 release says more than 240 tools over MCP, a person signs off before anything is final, and a WORM-based 17a-4 record. | [Business Wire, 26 October 2026](https://www.businesswire.com/news/home/20261026994351/en/Greenboard-Launches-GreenboardGo2.0-the-First-AI-Harness-Built-for-SEC-FINRA-Compliance) |

Keel, Kihan, Aqta ACTION-v1, and Microsoft AGT ADR 0030 ship exact-operation permits. GreenboardGo2.0 ships a BD/RIA compliance AI harness with more than 240 tools over MCP, human sign-off, and a 17a-4 record. GatePass's angle is a playbook-scoped mandate and a portable revocable Decision Record that composes into those systems. None of these names is a GatePass customer.

`@gatepass/keel-permit-map` is an experimental map to draft-munoz-scitt-permit-profile-01. It is not authorship of the draft, not an RFC, and not a COSE or SCITT implementation. The local comparator reports attenuation only for the fields it publishes. `@gatepass/aqta-action` is an experimental map onto ACTION-v1-shaped JSON, signed with the sample key. Neither package calls the network.

## Attenuation across drafts

Attenuation and cascade revocation are already specified in public IETF individual drafts. GatePass does not originate them, and it did not invent offline receipts. Asqav and AER-1 already publish cross-format receipt checks. This repository is not the only verifier of that kind. `@gatepass/keel-permit-map` runs one experimental independent comparator for [draft-hulea-wimse-agent-mandate-01](https://datatracker.ietf.org/doc/html/draft-hulea-wimse-agent-mandate-01), [draft-nelson-agent-delegation-receipts-11](https://datatracker.ietf.org/doc/html/draft-nelson-agent-delegation-receipts-11), and [draft-hamr-oauth-agent-delegation-04](https://datatracker.ietf.org/doc/html/draft-hamr-oauth-agent-delegation-04) semantics. The field mapping is local, under `decision_details.gatepass_local_draft_view`. The package README lists where the profiles disagree. The local note is [IMPLEMENTATION_REPORT.md](IMPLEMENTATION_REPORT.md). It is not an IETF submission.

[draft-hulea-wimse-agent-mandate-01](https://datatracker.ietf.org/doc/html/draft-hulea-wimse-agent-mandate-01) (C. Hulea, published 1 November 2026) Section 4.7 and Table 2 treat an equal constraint as attenuated. Section 4.8 decrements `max_depth`. The default is 0. Section 9.3 step 7 records `revoked` when an ancestor's status value is INVALID.

[draft-nelson-agent-delegation-receipts-11](https://datatracker.ietf.org/doc/html/draft-nelson-agent-delegation-receipts-11) (R. Nelson, published 9 October 2026) Section 8.5 rejects equal scope: a child must have strictly fewer `allowedActions` entries, and it must carry the parent's `deniedActions`. Section 9.3 walks every ancestor and denies with `ANCESTOR_REVOKED`.

An equal-scope child is the split. The hulea-01 profile accepts it. The nelson-11 profile rejects it. The hamr-04 profile accepts it, because Section 6 is set containment. A revoked middle ancestor fails the hulea-01 and nelson-11 walks. Hamr-04 Section 17 defines no revocation, so that profile does not fail the same chain for the revoked flag. The playbook profile only looks at the immediate parent. None of this is an RFC, and none of it checks a signature.

`modelVersion`, `promptHash`, and `outputHash` stay designed to support recordkeeping. They are not a FINRA or SEC certification.

Stripe Treasury's public preview (19 November 2026) lets an agent move funds within limits set on Stripe. `@gatepass/stripe-treasury` does not call Stripe. It records an exact-argument permit and a Decision Record a counterparty can check offline. AER-1 (draft-zambo-aer1-26) is a receipt vocabulary this repo maps into and out of. The map is [AER1.md](AER1.md). Asqav and the AER-1 reference runner already publish cross-format checks. This map is not those runners.
