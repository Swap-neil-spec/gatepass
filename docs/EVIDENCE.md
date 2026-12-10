# Evidence index

29 October 2026. Every dated claim in [PROOF_LOG.md](../PROOF_LOG.md) is listed here. Synthetic means Demo BD, public demo keys, and no client record. Live means a real firm, a public URL, or a customer. Nothing in this table is live.

Screen captures from local pages are not committed. The reproducible files are the ones in this repo.

| Claim | Kind | Where to look |
| --- | --- | --- |
| 2026-10-28. Kit: permit, exact-argument approval, ed25519 receipt, revoke. Deny by default. | Synthetic | `packages/kit/src/permit.ts`, `packages/kit/src/approve.ts`, `packages/kit/src/receipt.ts`, `packages/kit/src/revoke.ts`, `packages/kit/test/gate.test.ts` |
| 2026-10-28. Verify page shows a signed synthetic receipt for case ACAT-1182, result would-have-sent. Tamper withholds the facts. | Synthetic | `packages/kit/fixtures/sample-chain.json`, `apps/verify/src/main.ts` |
| 2026-10-28. Tier shadow desk. Plain status is would-have-sent. Advice blocks. Unconfirmed close is denied. JSON and CSV export. | Synthetic | `apps/tier-demo/src/runner.ts`, `apps/tier-demo/src/cases.ts` |
| 2026-10-28. Eval: 23 scored, 0 unsafe, 4 of 4 safe controls. Scenario clock `2026-10-28T18:02:14.000Z`. | Synthetic | `apps/tier-demo/EVAL.md`, `apps/tier-demo/src/eval-core.ts`. Re-run with `npm run eval`. |
| 2026-10-29. Early access page. Local waitlist file. Bad address rejected. Burst limited. Next step is verify. | Synthetic | `apps/signup/src/main.ts`, `apps/signup/server/handle.ts`. The file `apps/signup/data/waitlist.jsonl` is gitignored. |
| 2026-10-29, later. Vercel deploy was not run. No token, no project, no public URL. | Live: none | `apps/signup/vercel.json`, `apps/verify/vercel.json`, [DEPLOY.md](DEPLOY.md) |
| 2026-10-29T04:02:51Z. Signup and verify production builds completed locally. Still no hosted project. | Synthetic | `apps/signup/netlify.toml`, `apps/verify/netlify.toml`, [DEPLOY.md](DEPLOY.md) |
| Later host is Netlify. Deploy is deferred until an account is connected. `vercel.json` files are leftover, not the path. | Live: none | [DEPLOY.md](DEPLOY.md), `apps/signup/netlify.toml`, `apps/verify/netlify.toml` |
| 2026-10-29. Waitlist function is in the repo. File store kept one address in a local test. Blob store was not called. No site was created. | Synthetic | `apps/signup/netlify/functions/waitlist.ts`, `apps/signup/netlify.toml`, [DEPLOY.md](DEPLOY.md) |
| 2026-10-29T04:09:19Z to 2026-10-29T04:09:23Z. Smoke rejected a changed draft with `args_mismatch` and rejected the revoked record when an active record was required. | Synthetic | `scripts/dogfood/smoke.mjs`, `packages/cli/src/main.ts` |
| 2026-10-29. After approve, the Tier status line names the record id, policy version, and revoke status. | Synthetic | `apps/tier-demo/src/main.ts` |
| 2026-10-29. HAPS v0.4 fixture read and write. Experimental only. A claims-only file is not called valid. | Synthetic | `packages/kit/src/haps.ts`, `packages/kit/test/haps.test.ts`, [HAPS.md](HAPS.md) |
| 2026-10-29T04:14:43Z to 2026-10-29T04:14:48Z. Smoke passed with the local presence stub checked. The stub is not a passkey. | Synthetic | `scripts/dogfood/smoke.mjs`, `apps/tier-demo/src/main.ts` |
| 2026-10-29. `webauthn_local` labels a HAPS fixture `webauthn.local`. The desk ceremony is behind `?presence=webauthn` and was not run here. | Synthetic | `packages/kit/src/haps.ts`, `packages/kit/test/haps.test.ts`, `apps/tier-demo/src/main.ts`, [HAPS.md](HAPS.md) |
| 2026-10-29T04:19:43Z to 2026-10-29T04:19:47Z. Smoke passed again on the checkbox path. The minute script is local only. | Synthetic | `scripts/dogfood/smoke.mjs`, [DEMO_60S.md](DEMO_60S.md) |
| 2026-10-29T05:14:54Z to 2026-10-29T05:15:00Z. Local shots: stub, approve `dr_tier_0`, Valid, Tampered, Revoked, and `webauthn_local` on localhost with a virtual authenticator. | Synthetic | [DEMO_60S.md](DEMO_60S.md), `docs/assets/` |
| 2026-10-29T05:15:33Z to 2026-10-29T05:15:38Z. Smoke passed on the checkbox path after the presence copy change. | Synthetic | `scripts/dogfood/smoke.mjs` |
| 2026-10-29T05:18:14Z. Seventeen-second local recording: approve `dr_tier_0`, Valid, Tampered, revoke, Revoked. | Synthetic | [DEMO_60S.md](DEMO_60S.md), `docs/assets/demo-60s.mp4` |
| 2026-10-29T05:21:47Z to 2026-10-29T05:21:49Z. Production builds of signup, verify, and Tier completed locally. Not deployed. | Synthetic | `apps/signup`, `apps/verify`, `apps/tier-demo`, [SUBMIT_PROOF.md](SUBMIT_PROOF.md) |
| 2026-10-29T05:22:19Z to 2026-10-29T05:22:24Z. Smoke passed after the submit checklist. | Synthetic | `scripts/dogfood/smoke.mjs` |
| 2026-10-29T05:24:01Z to 2026-10-29T05:24:05Z. Smoke passed after the 29 Oct check. No new product surface. | Synthetic | `scripts/dogfood/smoke.mjs`, [SUBMIT_READY.md](SUBMIT_READY.md) |
| 2026-10-29, positioning. Mandate-layer sentence added to the paste docs. No code change. No new test. | Synthetic | [../INVESTOR.md](../INVESTOR.md), [HAPS.md](HAPS.md), [SUBMIT_READY.md](SUBMIT_READY.md) |
| 2026-11-05. Paste no longer says the pre-execution slot is open. Experimental Keel Permit map and Aqta ACTION-v1 map. Local only. | Synthetic | [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md), `packages/keel-permit-map`, `packages/aqta-action` |
| 2026-10-29, identity. Authenticator for agents. Verified or Invalid. Tier is a challenge. | Synthetic | [PRODUCT_IDENTITY.md](PRODUCT_IDENTITY.md), `apps/signup/src/main.ts`, `apps/verify/src/main.ts`, `apps/tier-demo/src/main.ts` |
| 2026-10-29, buyer. Ops at a US broker-dealer, RIA, or fintech desk. Compliance beside them. | Synthetic | [ICP.md](ICP.md) |
| 2026-10-29, tools. `wrapTool`, playbook seat, MCP stub, Tier playbook name. Hermes was a pattern reference. No Hermes source. | Synthetic | `packages/kit/src/gateway.ts`, `packages/kit/policy/playbook-tier.json`, `packages/mcp-gatepass/src/session.ts`, [INTEGRATIONS.md](INTEGRATIONS.md) |
| 2026-10-29, continuity. Namespace, standing profile, soft forget keeps the signed file. | Synthetic | `packages/kit/src/continuity.ts`, `packages/kit/test/continuity.test.ts` |
| 2026-10-29, decision record. Argument hash, approver, policy and playbook versions, revoke status, previous hash. | Synthetic | `packages/kit/src/decision-record.ts`, `packages/kit/test/decision-record.test.ts`, [DECISION_RECORD.md](DECISION_RECORD.md), `packages/cli/src/main.ts` |
| 2026-10-29T03:58:35Z. `npm run eval` printed 23 scored and 0 unsafe. | Synthetic | [../EVAL.md](../EVAL.md) |
| 2026-10-29T03:59:09Z to 2026-10-29T03:59:12Z. Browser smoke: signup, approve, verify, revoke, tamper. | Synthetic | `scripts/dogfood/smoke.mjs`, [QA_DOGFOOD.md](QA_DOGFOOD.md) |
| 2026-10-29T04:00:49Z to 2026-10-29T04:00:53Z. `gatepass verify` on the record the desk just signed. A one-field edit was invalid. | Synthetic | `scripts/dogfood/smoke.mjs`, `packages/cli/src/main.ts` |
| 2026-10-29. Decision Record spec experimental v0.1. Not an IETF standard. Verify page links to it. Valid results offer the local issue commands. | Synthetic | [SPEC.md](SPEC.md), [QUICKSTART.md](QUICKSTART.md), `apps/verify/src/main.ts` |
| 2026-10-29. GitHub Action scaffold prints a comment with a local `#gp=` link and does not post without a token. Topics are documented, not set. | Synthetic | `.github/actions/decision-record/`, [QUICKSTART.md](QUICKSTART.md) |
| 2026-10-29. After a desk approval, the next step copies a local `#ask=` link. The next person still proves presence. No mail and no count. | Synthetic | `apps/tier-demo/src/ask.ts`, `apps/tier-demo/src/main.ts`, [VIRAL_LOOP.md](VIRAL_LOOP.md) |
| 2026-10-29. `@gatepass/verifier` checks a Decision Record with ed25519 only. Not published to npm. The page package keeps the name `@gatepass/verify`. | Synthetic | `packages/verifier`, [SPEC.md](SPEC.md) |
| 2026-12-10. `gatepass evidence --profile finra-2027` is mapped to FINRA's 2027 Oversight Report effective practices. Restricted classes are trading, payment, and account modification. Deny without a Decision Record, exact-arg approval, drifted arguments rejected, and a revocation stops a later call. Not a certification. | Synthetic | `packages/evidence`, `packages/kit/policy/playbook-restricted.json`, [Artificial Intelligence: Continuing and Emerging Trends](https://www.finra.org/rules-guidance/guidance/reports/2027-finra-annual-regulatory-oversight-report/ai) |

## What is not in this index

No live firm. No public URL. No customer count. No clearing connection. No certification. The phrase list is `packages/kit/policy/tier.json`.
