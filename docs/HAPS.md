# HAPS, experimental

29 October 2026. HAPS v0.4 is iProov's experimental draft for a signed consent credential: a provider asserts that a person approved one action. The public schema is a claims object with `intent_hash`, `presentation_hash`, `aud`, `jti`, `iat`, `exp`, `assurance`, and `providerCertification`.

GatePass does not implement that protocol, does not verify a provider JWT, and does not reproduce their published test-vector hashes. Passing the tests in this repo is not HAPS conformance.

What we do:

- `writeHapsFixture` puts a signed Decision Record next to a v0.4-shaped claims object. The intent hash is SHA-256 of our canonical arguments, encoded unpadded base64url, with the `sha256:` prefix their schema allows.
- `readHapsFixture` accepts that file, or a bare claims object like their webauthn sample.
- A bare claims object is recognized and is not called valid. Permission, playbook, and revoke are not in it.
- A fixture that includes a Decision Record is valid only when that record's signature checks and the arguments match. Revoke status still comes from GatePass.
- `assurance.level` is their enum `HAPS-PoHP-1` so the shape is familiar. `assurance.method` is the honest field: `passkey.stub`, `webauthn.local`, `software.approver`, or `policy.standing`. The stub is a checkbox. `webauthn.local` is written only after this browser's `navigator.credentials.create` returns a credential. Neither is an iProov passkey, and software can still set the stub.

Pitch, after the tests: HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains.

The HAPS README says the protocol does not confer standing authority or scope. [HAPS](https://github.com/iProov/HAPS). withHuman introduces AAP as an approval layer at the tool call. [withHuman](https://withhuman.ai/blog/introducing-withhuman). Keel, Aqta, and Project AIR now ship boundary permits and records. This repo still only reads and writes an experimental HAPS fixture, plus the experimental maps in [BOUNDARY_MAPS.md](BOUNDARY_MAPS.md). That is not HAPS conformance, and it is not a claim that the pre-execution slot is empty.

```bash
npm run gatepass -- verify record.json --args args.json --haps-out /tmp/haps.json
npm run gatepass -- verify /tmp/haps.json --args args.json
```

A Decision Record inside a fixture still takes the GatePass checks. If `approverId` equals `agentId`, the fixture is rejected. `modelVersion`, `promptHash`, and `outputHash` are fields on that Decision Record. They are designed to support recordkeeping. They are not HAPS claims, and this file is not conformance and not a certification.

High-risk tools in the demo playbook refuse to run unless `presence` is `webauthn_local`. The desk sets that only after `navigator.credentials.create` and `navigator.credentials.get` both return on `http://localhost:4174`. The relying party id is `localhost`. `http://127.0.0.1:4174` cannot complete the call. If the browser has no authenticator, the high-risk approve does not record. The kit does not check the authenticator signature. The browser ceremony is the presence proof. It is not authority. The playbook and the Decision Record are the mandate.

`passkey_stub` remains a valid label for an old record and for `http://localhost:4174/?presence=stub`. The gateway accepts that label only when `allowPresenceStub` is set. The default desk does not set it. The HAPS method string for that label is still `passkey.stub`. This file is still not HAPS conformance.
