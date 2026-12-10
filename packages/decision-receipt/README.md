# Decision receipts

7 December 2026. This package exports a GatePass Decision Record, and the SEP-2848 outcome entry that names it, as a decision receipt and an outcome receipt from [draft-gruszka-audit-decision-receipts-14](https://www.ietf.org/archive/id/draft-gruszka-audit-decision-receipts-14.txt). `gatepass verify` reads the file back.

It is compatible with draft-14 (experimental) for Sections 3.2, 3.3, 3.4, 3.8, 3.9, and 3.10, and for Appendix B steps 1, 2, 3, and 6. The test package named in Appendix A.5 is `draft-gruszka-audit-decision-receipts-13-test-vectors.tar.gz`, SHA-256 `bafec66f7d357a8d317e2bea30795598fade438c6b88a839c002a7aac200a8df`. Of the vectors in `expected.json`, `cose/expected-cose.json`, and `added-13/expected-13.json`, 199 pass here. 62 are not run.

Those 62 are the vectors for Section 3.5 over a set of receipts, Section 3.11 and Section 3.11.6 approver signatures and passkeys, Section 3.12 cited evaluation receipts, Section 4 consumption, and the flags those checks need. Section 3.7 and Appendix A.4, the SCITT registration examples, are not checked. IPv6 literals inside a StringOrURI value are not fully checked. This package is not an IETF submission and not a certification. The test keys in the draft are for the vectors only.

## What an export says

The payload is RFC 8785 JSON. The signature is Ed25519. `proposedAction.parametersDigest.sha256` is SHA-256 of the canonical action bytes: firm, agent, permit, tool, and arguments. That is the same preimage as `actionHash`. The local passkey prototype in `@gatepass/kit` uses that digest as the WebAuthn challenge. See [packages/kit/README.md](../kit/README.md).

DSSE uses payload type `application/vnd.in-toto+json` and predicate type `https://signed-evidence.org/receipts/decision/v0.1` or `https://signed-evidence.org/receipts/outcome/v0.1`. COSE_Sign1 is tag 18, `alg` -8, content type `application/json`, and a `kid` that is the COSE Key Thumbprint of the OKP key. The COSE payload is the object `{predicate, type}`.

`decisionMaker.id` is `gatepass:auditor`, signed by the sample auditor key. The outcome receipt is signed by the sample firm key. `executor.id` is the agent on the decision. The draft requires those keys to differ. A shadow outcome uses status `partial` or `refused`, with `effectDigest` over `{disposition, effect, invoked}`. It does not pass Case 3, because the effect did not leave the desk. The outcome entry itself is a string in `limitations`, because Figure 2 has no open object. The Decision Record is a string in `traceContext`, which Figure 1 leaves open, so the nulls in the record stay inside that string.

`validity.expiresAt` is 24 hours after `decidedAt` unless the caller passes another time. The Decision Record has no expiry. `notChecked` says the window is local.

## Run

```bash
npm run gatepass -- verify packages/evidence/fixtures/sample-bundle/receipts/dr_2.dsse.json
npm run gatepass -- verify packages/evidence/fixtures/sample-bundle/receipts/oc_sample01.dsse.json \
  --decision packages/evidence/fixtures/sample-bundle/receipts/dr_9.dsse.json
```

The first line is the sample draft. The second is the shadow outcome for the approved send. Omit `--t` and the audit time is the decision time. That shows the receipt was inside its window when it was issued. It does not show that the window is still open.
