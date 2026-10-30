# GatePass OSS Kit — Pre-release Gaps

> **PRIVATE / PRE-RELEASE.** Internal checklist for a later public cut. Not a public roadmap, not a commitment, and not traction. Do not publish this file as product status.

## This prep

Not a close-out. The boxes below stay open.

Added in the kit-prep branch: root `LICENSE` (Apache-2.0 text, replacing the previous MIT `LICENSE` file), `NOTICE`, `CONTRIBUTING.md`, `SECURITY.md`, `schema/decision-record.schema.json`, and `docs/oss/README.md`. Package `license` fields still say `MIT`. The schema matches `packages/verifier` (Ed25519 only, `sha256:` hex digests, sorted-key JSON canonicalization). It does not match an earlier draft that allowed ES256, RFC 8785, and an embedded verification object. The schema `$id` is not hosted. npm was not published. The repository was not made public.

## Repository and history

- [ ] Create the public repo from a **fresh history** (new repo or squashed orphan branch); do not publish existing private history.
- [ ] Scan full tree and history for secrets (for example gitleaks or trufflehog); rotate anything ever committed.
- [ ] Remove internal paths, hostnames, env files, deploy configs (hosting site IDs and similar), and internal notes or drafts.
- [ ] Remove or separate any hosted-only code (signing, approvals, Mars).
- [ ] Search for personal emails, internal URLs, and TODOs that name private systems.

## Licensing and legal

- [ ] `LICENSE` (Apache-2.0) and `NOTICE` are in the tree. Confirm the copyright holder name. Reconcile package manifests that still say `MIT`.
- [ ] Add SPDX headers (`SPDX-License-Identifier: Apache-2.0`) to source files.
- [ ] Audit third-party dependency licenses for compatibility.
- [ ] Decide DCO enforcement (DCO GitHub App). The contributing guide drafts DCO and no CLA. Enforcement is not wired up.
- [ ] Add `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1) and an enforcement contact.
- [ ] Check "GatePass" trademark and name-usage guidance.
- [ ] Patent review before any public grant. Hold the public cut until that review and the bios are filled in.

## npm package

- [ ] Check availability of the `@gatepass` npm scope and `@gatepass/verifier`. Pick a fallback name if taken.
- [ ] Reserve the scope; enable 2FA for publishers; use npm provenance on publish.
- [ ] Ensure a published verifier command works with no network dependency on hosted services (offline verification with the key supplied in the record).
- [ ] Do not publish from the kit-prep branch.

## Spec and schema

- [ ] Schema in this branch matches the verifier. Finalize canonicalization and signing-input rules in spec prose if they still drift from `packages/verifier/src/canonical.ts`.
- [ ] Host the schema `$id` URL, or change it, before calling the schema published.
- [ ] Publish test vectors covering Valid, Tampered, Revoked, and Rejected, and each error string. Tests today live in `packages/verifier/test/`. There is no `test-vectors/` directory.
- [ ] The verifier does not implement JWKS or a revocation-list format. Document that, or implement it, before the public spec claims key discovery.
- [ ] Mark the spec experimental. Define a versioning and compatibility policy. File field `v` is integer `1`. Spec prose is labeled v0.1.

## CI

- [ ] CI to validate the schema (meta-schema check) and validate records against it. A verifier test checks that an issued record matches the schema's keys and patterns. It is not a full meta-schema job.
- [ ] CI for verifier unit tests on supported Node versions.
- [ ] Lint, secret scanning, and dependency audit in CI.
- [ ] Release workflow with signed tags and npm provenance.

## Security and docs

- [ ] Switch the security contact from the temporary address in `SECURITY.md` to `security@usegatepass.com`. Enable GitHub private vulnerability reporting.
- [ ] When a public repo is cut, move `docs/oss/README.md` to that repo's `README.md` and verify the links. Do not replace this monorepo's product README with the kit page.
- [ ] Remove the npm placeholder once `@gatepass/verifier` is actually published.
- [ ] No traction, customer, or metric claims in public docs unless verified.
