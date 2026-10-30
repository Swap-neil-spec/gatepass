# Security Policy

## Reporting a vulnerability

Please report vulnerabilities **privately**. Do not open a public issue, PR, or discussion.

- Email: **neilg8229@gmail.com** (temporary; will move to `security@usegatepass.com`)
- Subject: `[GatePass Security] <short summary>`
- Include: affected component and version/commit, reproduction steps or proof of concept, impact, and any suggested fix.
- GitHub private vulnerability reporting may also be enabled on this repo; either channel is fine.

We aim to acknowledge reports within 3 business days and to share a remediation plan after triage. Please allow reasonable time for a fix before public disclosure; we are happy to coordinate disclosure and credit reporters who want it.

## Scope

**In scope for this policy:**

- The reference verifier (`packages/verifier`, package name `@gatepass/verifier`), including signature verification, payload hashing and canonicalization, and status determination (Valid / Tampered / Revoked / Rejected).
- The Decision Record JSON Schema and spec, where an ambiguity enables a forged or misclassified record to verify as Valid.
- Example code and verifier tests in this repo.

**Out of scope for the kit policy.** Issues can still be reported to the same address. They are product issues, not kit-schema issues:

- Hosted signing, approvals, and Mars, including product apps in this monorepo, and the sites `usegatepass.com` / `verify.usegatepass.com`.
- Denial-of-service via volumetric traffic, social engineering, physical attacks, and findings that require a compromised end-user device.
- Reports from automated scanners without a demonstrated impact.

## Supported versions

The kit is pre-1.0 and experimental. Only the latest revision of the verifier in this repo receives security fixes. The npm package is not published.

## Safe harbor

Good-faith research that follows this policy, avoids privacy violations and service disruption, and does not access data that is not yours will not be pursued legally by the maintainers.
