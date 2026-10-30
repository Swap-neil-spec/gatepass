# GatePass Verifier Kit

**Draft README for a later public verifier kit.** This page is not the product README. This monorepo still contains product apps. Nothing in this prep is published to npm. Public release stays on hold.

**A portable Decision Record — a verifiable receipt for an agent action.**

When an AI agent does something that matters (moves money, deploys code, sends a message), someone or something decided it was allowed. GatePass turns that decision into a **Decision Record**: a small, signed JSON document anyone can verify offline, without trusting the system that produced it.

Prepared here:

- **Decision Record JSON Schema** — [`schema/decision-record.schema.json`](../../schema/decision-record.schema.json) (experimental). The `$id` URL is not hosted.
- **Reference verifier** — [`packages/verifier`](../../packages/verifier/README.md), package name `@gatepass/verifier`. The page package is already `@gatepass/verify`.
- **Spec prose** — [`docs/SPEC.md`](../SPEC.md), experimental v0.1. The field `v` inside a record is the integer `1`.
- **Tests** — `packages/verifier/test/`. There is no separate `test-vectors/` directory yet.

## Verify a record

> Placeholder: the package is not yet published. This prep does not publish it.

```bash
npx @gatepass/verifier record.json
```

In this repo, after `npm install`, the same checker is:

```bash
npm run gatepass -- sample --out /tmp/gatepass-decision.json
npm run verifier -- /tmp/gatepass-decision.json
```

Every record resolves to one of four results. The words are capitalized, matching `verifyRecord`:

| Result | Meaning |
| --- | --- |
| **Valid** | Signature and payload hash match, `approverId` is null or a different party from `agentId`, and the record is not revoked. A `result` of `denied` can still be Valid. |
| **Tampered** | The record is malformed, a signature or payload hash does not match, or supplied arguments do not hash to `argsHash` and `actionHash`. |
| **Revoked** | The signature matches, and `revokeStatus` or `result` is `revoked`. |
| **Rejected** | The signature matches, and `approverId` equals `agentId` (same party). That is not the same thing as `result: "denied"`. |

The checker does not read an expiry field. The record has none. It does not fetch a JWKS. The public key is inside the file.

Prefer a browser? Paste a record at **https://verify.usegatepass.com**.

## How it works (short)

1. The argument object is canonicalized and hashed with SHA-256. The record stores `argsHash` and `actionHash` as `sha256:` plus 64 lowercase hex characters. The arguments themselves are not in the file.
2. The signer canonicalizes every field except `payloadHash` and `signature` (sorted object keys, then `JSON.stringify`) and signs that UTF-8 text with Ed25519. `alg` is the string `ed25519`. The public key and the signature are lowercase hex.
3. A verifier recomputes the hash, checks the signature against `publicKey`, then applies the same-party and revoke rules.

That canonical form is the code in `packages/verifier/src/canonical.ts`. It is **not** RFC 8785 (JCS): it rejects nesting deeper than 8, non-finite numbers, and the keys `__proto__`, `prototype`, and `constructor`. ES256 and JOSE `EdDSA` are not accepted. Hashes are not unpadded base64url.

The spec is experimental and may change before 1.0. Feedback welcome — see [CONTRIBUTING.md](../../CONTRIBUTING.md).

## What the kit covers

**Intended for a later public cut (Apache-2.0):** Decision Record spec, JSON Schema, reference verifier, and tests.

**Not this kit:** hosted signing and key management, approval workflows, and Mars. You do not need those to verify a record. This monorepo still contains product apps. This prep does not publish them.

## Links

- Website: https://usegatepass.com
- Verifier: https://verify.usegatepass.com
- Security: [SECURITY.md](../../SECURITY.md)

## License

[Apache License 2.0](../../LICENSE). Copyright 2026 Swapnil Gaikwad.

Package manifests in this monorepo still say `MIT`. See [NOTICE](../../NOTICE). Do not treat this page as a completed relicensing or as a published package.
