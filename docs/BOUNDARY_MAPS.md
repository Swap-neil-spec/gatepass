# Boundary maps, experimental

5 November 2026. Exact-argument binding is already shipping outside this repo. These notes say what GatePass composes with. They are not customers, partners, or certifications.

| Layer | What it is | Where to read it |
| --- | --- | --- |
| HAPS | Presence. A provider asserts that a person approved one action. | [HAPS.md](HAPS.md), [github.com/iProov/HAPS](https://github.com/iProov/HAPS) |
| AAP / withHuman | The ask and the routing decision. The public decision has no requester and no approver. | [packages/aap-adapter/README.md](../packages/aap-adapter/README.md), [withHuman](https://withhuman.ai/blog/introducing-withhuman) |
| Keel Permit | A Pre-Execution Authorization Record. `binding_request_hash` commits to the request. A Closure Record commits to what was dispatched. | [draft-munoz-scitt-permit-profile-00](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-00), expires 15 November 2026 |
| Aqta ACTION-v1 | A signed `ALLOWED` or `BLOCKED` record with `args_hash`, checked offline. | [ACTION-v1](https://github.com/Aqta-ai/attestation-spec/blob/main/spec/ACTION-v1.md) |
| AGT ADR 0030 | Approval bound to `action_digest`. The runtime fails closed. | [ADR 0030](https://microsoft.github.io/agent-governance-toolkit/adr/0030-action-bound-approval-protocol/) |
| Project AIR | Containment. A sensitive tool call halts until an Auth0 or passkey step-up. | [vindicara-inc/projectair](https://github.com/vindicara-inc/projectair) |

GatePass is the playbook-scoped mandate and the portable Decision Record that composes into those chains. It does not claim the pre-execution permit slot is empty.

`@gatepass/keel-permit-map` is an experimental map onto Permit-shaped JSON for that draft only. It is not authorship of the draft, not an RFC, and not a COSE or SCITT implementation. `@gatepass/aqta-action` is an experimental map onto ACTION-v1-shaped JSON, signed with the sample key. Neither package calls the network.

`modelVersion`, `promptHash`, and `outputHash` stay designed to support recordkeeping. They are not a FINRA or SEC certification.
