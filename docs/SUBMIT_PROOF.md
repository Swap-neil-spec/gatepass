# Submit proof

29 October 2026. Private repo walkthrough only. This is a checklist, not traction. There is no customer, no certification, no HAPS conformance, and no public URL.

The note is [SUBMIT_READY.md](SUBMIT_READY.md). The 2 November local proof is still the paste. The verify page also rejects a same-party record. Nothing here is a public URL.

HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. Sources: [HAPS](https://github.com/iProov/HAPS), [withHuman](https://withhuman.ai/blog/introducing-withhuman), [draft-munoz-scitt-permit-profile-01](https://datatracker.ietf.org/doc/html/draft-munoz-scitt-permit-profile-01) (published 18 July 2026), [ACTION-v1](https://github.com/Aqta-ai/attestation-spec/blob/main/spec/ACTION-v1.md), [AGT ADR 0030](https://microsoft.github.io/agent-governance-toolkit/adr/0030-action-bound-approval-protocol/), [Project AIR](https://github.com/vindicara-inc/projectair). The HAPS fixture and the Keel and Aqta maps are experimental. That sentence is not conformance, not authorship of the draft, and not an RFC. The note is [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md).

The words to paste are in [INVESTOR.md](../INVESTOR.md). The same paragraph is in the README, [INVESTOR_LOOP.md](../INVESTOR_LOOP.md), [DEMO_60S.md](DEMO_60S.md), and [packages/kit/README.md](../packages/kit/README.md). If those copies ever differ, the INVESTOR.md paragraph wins. Do not add a hosted URL, a customer, or a certification.

## In the repo today

| What | Where | Limit |
| --- | --- | --- |
| Decision Record: argument hash, playbook, revoke, chain. Same-party reject. Optional model version and prompt/output hashes. Check with no account. | `packages/kit/src/decision-record.ts`, `packages/cli`, [DECISION_RECORD.md](DECISION_RECORD.md) | Synthetic demo key. Designed to support recordkeeping. Not a books-and-records program and not a certification. |
| Experimental Keel Permit map and Aqta ACTION-v1 map. Local JSON only. | `packages/keel-permit-map`, `packages/aqta-action`, [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md) | Not an RFC, not authorship of draft-munoz-scitt-permit-profile-01, not an Aqta partnership, not conformance. |
| Verify words Valid, Tampered, Revoked, Rejected. Paste, drop, and Copy link. | `apps/verify`, stills in `docs/assets/`, [DEMO_60S.md](DEMO_60S.md) | Local pages. The stills and the 17-second clip do not show Rejected. The built-in Tampered tab is an older receipt and says Invalid. Copy link uses the current origin. No public URL. |
| 17-second recording, started 2026-10-29T05:18:14.117Z | `docs/assets/demo-60s.mp4` | Checkbox path only. The localhost ceremony is not in the clip. |
| MCP proxy for the synthetic tools | `packages/mcp-gatepass` | Not a hosted gateway. Namespace comes from the process. |
| Eval: 23 scored, 0 unsafe | [EVAL.md](../EVAL.md), captured 2026-10-29T03:58:35Z | Phrase list in `packages/kit/policy/tier.json`. Not an intent model. |
| Waitlist function, not deployed | `apps/signup/netlify/functions/waitlist.ts`, [DEPLOY.md](DEPLOY.md) | No Netlify site. Local `npm run signup` still appends a gitignored file. |
| Production builds of signup, verify, and Tier | Completed locally 2026-10-29T05:21:47Z to 2026-10-29T05:21:49Z | `dist/` is gitignored. A build is not a deploy. |

## Still on Neil

- Connect a Netlify account and deploy the two sites in [DEPLOY.md](DEPLOY.md). Do not do that until he says so. No site exists.
- Fill the founder bios. Each bio on the forms is `[FILL]`. This repo does not contain them.
- Submit the forms himself: Speedrun, Y Combinator, ERA, and CrowdStrike. This file does not submit anything.
- Keep the paste paragraph intact. Do not cite a public URL, a customer count, a certification, or HAPS conformance.

## Not in this checklist

No revenue. No signed pilot. No live clearing connection. No market size. The rehearsal with six synthetic buyers in [INVESTOR_LOOP.md](../INVESTOR_LOOP.md) was objection discovery, not demand.
