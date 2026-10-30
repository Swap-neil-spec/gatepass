# Contributing to the GatePass Verifier Kit

Thanks for helping make Decision Records portable and verifiable. This guide covers the Decision Record specification, its JSON Schema, and the reference verifier. Hosted signing, approvals, and Mars are product surfaces in this monorepo. They are outside the kit this guide covers. This file does not publish the repository.

## Ways to contribute

- Report bugs or spec ambiguities via GitHub Issues.
- Propose Decision Record schema changes (see below).
- Add verifier tests and fixes.
- Improve docs and examples.

## Proposing Decision Record schema changes

1. Open an issue titled `schema: <short summary>` describing the problem, the proposed change, and compatibility impact (additive / breaking).
2. For non-trivial changes, include a short design note in the issue: motivation, field definitions, verification semantics, and how existing records verify afterwards.
3. Open a PR that updates **all** of:
   - `schema/decision-record.schema.json`
   - the spec prose in [`docs/SPEC.md`](docs/SPEC.md) (status semantics, canonicalization rules)
   - verifier tests under `packages/verifier/test/` (at least one Valid case and one failing case)
   - `CHANGELOG.md`, when that file exists (it does not yet)
4. Breaking changes to the file format require a new `v` value. The schema is **experimental**. The spec prose is labeled v0.1. The record field `v` is the integer `1`. Breaking changes are still possible but must be called out.

The schema matches what `packages/verifier` accepts today: `alg` is `ed25519` only, digests are `sha256:` plus lowercase hex, and the canonical form is sorted-key `JSON.stringify`, not RFC 8785. Do not add ES256, JCS, or an embedded `verification` object unless the verifier changes in the same PR.

## Verifier tests

- Every behavior change must come with a test: input record, expected status (`Valid`, `Tampered`, `Revoked`, `Rejected`), and the error string (`schema_invalid`, `payload_hash_mismatch`, `signature_mismatch`, `demo_key_not_synthetic`, `args_mismatch`, `same_party`).
- There is no `test-vectors/` directory yet. Tests live in `packages/verifier/test/` and `packages/kit/test/`.
- Tests must be deterministic and contain **no real keys, customer data, or secrets**. Use generated test keys only.
- Run the verifier tests locally before opening a PR: `npm test -w @gatepass/verifier`. Commands may change before 1.0.

## Pull request checklist

- [ ] Tests pass; schema still matches the verifier
- [ ] New or changed behavior has tests
- [ ] Docs and spec updated
- [ ] No secrets, internal URLs, or personal data
- [ ] Commits signed off (DCO)

## Developer Certificate of Origin (DCO)

We use the [DCO](https://developercertificate.org/) instead of a CLA. Sign off each commit:

```
git commit -s -m "your message"
```

This adds `Signed-off-by: Your Name <you@example.com>`, certifying you have the right to submit the work under Apache-2.0.

DCO enforcement is not wired up yet. Sign-off is the requested practice.

## Code of Conduct

This project will adopt a Code of Conduct (planned: Contributor Covenant 2.1) in `CODE_OF_CONDUCT.md`. Until then, be respectful and constructive; maintainers may moderate any interaction.

## Security issues

Do **not** open public issues for vulnerabilities. See [SECURITY.md](SECURITY.md).

## License

By contributing, you agree your contributions are licensed under the Apache License 2.0. Package manifests in this monorepo still say MIT. See [NOTICE](NOTICE).
