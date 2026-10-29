# HAPS, experimental

29 October 2026. HAPS v0.4 is iProov's experimental draft for a signed consent credential: a provider asserts that a person approved one action. The public schema is a claims object with `intent_hash`, `presentation_hash`, `aud`, `jti`, `iat`, `exp`, `assurance`, and `providerCertification`.

GatePass does not implement that protocol, does not verify a provider JWT, and does not reproduce their published test-vector hashes. Passing the tests in this repo is not HAPS conformance.

What we do:

- `writeHapsFixture` puts a signed Decision Record next to a v0.4-shaped claims object. The intent hash is SHA-256 of our canonical arguments, encoded unpadded base64url, with the `sha256:` prefix their schema allows.
- `readHapsFixture` accepts that file, or a bare claims object like their webauthn sample.
- A bare claims object is recognized and is not called valid. Permission, playbook, and revoke are not in it.
- A fixture that includes a Decision Record is valid only when that record's signature checks and the arguments match. Revoke status still comes from GatePass.
- `assurance.level` is their enum `HAPS-PoHP-1` so the shape is familiar. `assurance.method` is the honest field: `passkey.stub`, `software.approver`, or `policy.standing`. The stub is a checkbox. It is not WebAuthn, and software can set it.

Pitch, after the tests: HAPS proves a human approved. GatePass proves what was permitted, under whose playbook, and that it was later revoked.

```bash
npm run gatepass -- verify record.json --args args.json --haps-out /tmp/haps.json
npm run gatepass -- verify /tmp/haps.json --args args.json
```

High-risk tools in the demo playbook refuse to run unless `presence` is `passkey_stub`. That flag is not a passkey.
