# AER-1 corpus, local

23 November 2026. `@gatepass/aer1` checked the public corpus at <https://zambo.dev/aer1/corpus.json> after `npm run aer1-corpus`. That command is not part of `npm test`. It downloads the files, checks each sha256 against the index, checks the evaluated-set digest, and classifies every check. The bytes stay in `packages/aer1/.corpus-cache/`, which is gitignored. They are not vendored.

The index names draft-zambo-aer1-26, kit 1.5.7, 143 vectors, and 146 checks. The evaluated-set digest matched `sha256:60bf73f325793e16843370cfa24903bb0d017525cb297e42bebc35857e2db0d2`. The three extra checks are the workflow verdicts inside `base/merkle-vectors.json`. The draft text in one place says 124 vectors. The draft also says the published record governs when the counts differ. This run used the index.

| | pass | skip | mismatch |
| --- | ---: | ---: | ---: |
| checks | 146 | 0 | 0 |

Skip would mean this checker did not apply that check. Mismatch would mean it applied the check and disagreed with the corpus. A pass is agreement with the corpus expectation for a check this program implemented. It is not a certification, not a claim that this is the reference runner, and not a claim that a public URL was resolved.

| file | pass | skip | mismatch |
| --- | ---: | ---: | ---: |
| base/test-vectors/valid/bound-04.json | 1 | 0 | 0 |
| base/test-vectors/valid/deep-nesting.json | 1 | 0 | 0 |
| base/test-vectors/valid/edge-numbers.json | 1 | 0 | 0 |
| base/test-vectors/valid/empty-members.json | 1 | 0 | 0 |
| base/test-vectors/valid/feb29-leap.json | 1 | 0 | 0 |
| base/test-vectors/valid/fraction-one-digit.json | 1 | 0 | 0 |
| base/test-vectors/valid/input-hash-multikey-20.json | 1 | 0 | 0 |
| base/test-vectors/valid/large-payload.json | 1 | 0 | 0 |
| base/test-vectors/valid/legacy-02.json | 1 | 0 | 0 |
| base/test-vectors/valid/legacy-03.json | 1 | 0 | 0 |
| base/test-vectors/valid/legacy-real-2.json | 1 | 0 | 0 |
| base/test-vectors/valid/maximum-offset-timestamp.json | 1 | 0 | 0 |
| base/test-vectors/valid/metadata-hash-non-ascii-tool.json | 1 | 0 | 0 |
| base/test-vectors/valid/optional-members-18.json | 1 | 0 | 0 |
| base/test-vectors/valid/real-04.json | 1 | 0 | 0 |
| base/test-vectors/valid/real-1-bare.json | 1 | 0 | 0 |
| base/test-vectors/valid/receipt-01.json | 1 | 0 | 0 |
| base/test-vectors/valid/receipt-02.json | 1 | 0 | 0 |
| base/test-vectors/valid/receipt-03-live.json | 1 | 0 | 0 |
| base/test-vectors/valid/typographic-unicode.json | 1 | 0 | 0 |
| base/test-vectors/valid/uuid-v1-core.json | 1 | 0 | 0 |
| base/test-vectors/invalid/ax-base64-unpadded.json | 1 | 0 | 0 |
| base/test-vectors/invalid/ax-feb29-1900.json | 1 | 0 | 0 |
| base/test-vectors/invalid/ax-feb29-non-leap.json | 1 | 0 | 0 |
| base/test-vectors/invalid/ax-tool-empty-scope.json | 1 | 0 | 0 |
| base/test-vectors/invalid/bad-created-at.json | 1 | 0 | 0 |
| base/test-vectors/invalid/bad-id.json | 1 | 0 | 0 |
| base/test-vectors/invalid/bad-offset-range.json | 1 | 0 | 0 |
| base/test-vectors/invalid/bad-provenance.json | 1 | 0 | 0 |
| base/test-vectors/invalid/bad-verification-status.json | 1 | 0 | 0 |
| base/test-vectors/invalid/base64-pad-bit.json | 1 | 0 | 0 |
| base/test-vectors/invalid/base64-unpadded.json | 1 | 0 | 0 |
| base/test-vectors/invalid/bytes-not-base64.json | 1 | 0 | 0 |
| base/test-vectors/invalid/duplicate-member-name.json | 1 | 0 | 0 |
| base/test-vectors/invalid/feb29-1900.json | 1 | 0 | 0 |
| base/test-vectors/invalid/feb29-non-leap.json | 1 | 0 | 0 |
| base/test-vectors/invalid/hash-bad-format.json | 1 | 0 | 0 |
| base/test-vectors/invalid/hash-mismatch.json | 1 | 0 | 0 |
| base/test-vectors/invalid/id-trailing-newline.json | 1 | 0 | 0 |
| base/test-vectors/invalid/impossible-date.json | 1 | 0 | 0 |
| base/test-vectors/invalid/input-hash-key-order-20.json | 1 | 0 | 0 |
| base/test-vectors/invalid/input-hash-mismatch.json | 1 | 0 | 0 |
| base/test-vectors/invalid/leap-second-created-at.json | 1 | 0 | 0 |
| base/test-vectors/invalid/lowercase-timestamp.json | 1 | 0 | 0 |
| base/test-vectors/invalid/missing-output-hash.json | 1 | 0 | 0 |
| base/test-vectors/invalid/nil-uuid.json | 1 | 0 | 0 |
| base/test-vectors/invalid/non-utf8-bytes.json | 1 | 0 | 0 |
| base/test-vectors/invalid/payload-is-array.json | 1 | 0 | 0 |
| base/test-vectors/invalid/payload-omits-issuer-claims.json | 1 | 0 | 0 |
| base/test-vectors/invalid/provenance-control-char.json | 1 | 0 | 0 |
| base/test-vectors/invalid/provenance-trailing-newline.json | 1 | 0 | 0 |
| base/test-vectors/invalid/tampered-provenance.json | 1 | 0 | 0 |
| base/test-vectors/invalid/timestamp-no-timezone.json | 1 | 0 | 0 |
| base/test-vectors/invalid/tool-empty-name.json | 1 | 0 | 0 |
| base/test-vectors/invalid/tool-not-object.json | 1 | 0 | 0 |
| base/test-vectors/invalid/uppercase-id.json | 1 | 0 | 0 |
| base/test-vectors/invalid/version-downgrade.json | 1 | 0 | 0 |
| base/test-vectors/invalid-profile/missing-inputs.json | 1 | 0 | 0 |
| base/test-vectors/anchored/anchored-bad-id-version.json | 1 | 0 | 0 |
| base/test-vectors/anchored/anchored-bad-leaf-hash.json | 1 | 0 | 0 |
| base/test-vectors/anchored/anchored-bad-timestamp.json | 1 | 0 | 0 |
| base/test-vectors/anchored/anchored-missing-proof.json | 1 | 0 | 0 |
| base/test-vectors/anchored/anchored-unresolvable-anchor.json | 1 | 0 | 0 |
| base/test-vectors/anchored/anchored-valid.json | 1 | 0 | 0 |
| base/unicode-vectors.json | 5 | 0 | 0 |
| base/id-binding-vectors.json | 6 | 0 | 0 |
| base/anchor-vectors.json | 8 | 0 | 0 |
| base/chain-vectors.json | 7 | 0 | 0 |
| base/chain-vectors-v07.json | 28 | 0 | 0 |
| base/commitment-vectors.json | 8 | 0 | 0 |
| base/merkle-vectors.json | 12 | 0 | 0 |
| workflow-merkle-seq-output-v1.json | 8 | 0 | 0 |
| total | 146 | 0 | 0 |

`gatepass-verify conformance` is a different command. It still reports AER-1 as unsupported, because that package does not implement the format. The table above is this bridge only.

## What the passes do not cover

Section 9 says a receipt is retrievable at a public URL. This checker does not fetch `https://zambo.dev/run/`. The id-binding vectors carry `expected_id` or `resolved_record` in the file, so those six passes did not use the network. Without one of those, `id_verdict` is `unverified`.

Anchor outcomes follow the corpus rule that a log host ending in `.invalid` does not resolve, and any other well-formed log host in the fixture stands for a resolvable log. That is the offline stand-in in the published runner. It is not a live anchor check and not Section 10 against a relay.

`base/chain-vectors.json` links SHA-256 of the decoded `canonical_bytes`. That is the construction named in that file. It is narrower than the Section 7.1 entry digest used by `base/chain-vectors-v07.json`. Both agreed with the published expectations. A chain that is shortened and relinked still verifies. The draft says the chain alone is not truncation-proof. This run does not add an outside commitment beyond the commitment vectors themselves.

## Where the draft and the corpus differ

Section 6 says a schema 0.4 receipt without `metadata_hash` MUST fail. `base/test-vectors/valid/bound-04.json` is schema 0.4, has no `metadata_hash`, and lives under `valid/`. The v1.5.7 runner accepts it. This checker follows the corpus, so that file is a pass. When `metadata_hash` is present, this checker recomputes it. `real-04.json` and `metadata-hash-non-ascii-tool.json` passed that recompute. Receipts this package exports always include `metadata_hash`.

A legacy 0.2 or 0.3 receipt that passes is a legacy acceptance. `gatepass verify` says so. It is not a plain pass under schema 0.4.

`JSON.parse` drops a duplicate member and turns `5.0` into `5`. The duplicate-member vector is scanned as raw text. The commitment vector `x-entry-count-float` is rejected because the raw slice shows a decimal `entry_count`. Those two passes depend on keeping the file bytes.

## Export limits

The export uses provenance `OBSERVED VIA GATEWAY`. The class `EXECUTED BY ZAMBO` allows another system name in that position. This package does not substitute one, because the fixture did not execute the call. The canonical bytes say `execution` is `not_executed`.

`reversal` is omitted. In AER-1 that member is compensation of an effect. In GatePass, `revokeStatus` is withdrawal of authority. A revoked Decision Record can still be exported. The revoke is inside the embedded record, not in `reversal`.

The receipt id is 16 bytes of SHA-256 over `gatepass.aer1/1:` and the Decision Record id, with the version nibble set to 5 and the RFC 4122 variant bits set. It is not an RFC 4122 UUID version 5, which is SHA-1, and it is not a strict version-4 id. The disinterested anchor tier in the corpus requires a version-4 id. Exports are not in that tier.

`execution_context` is outside `metadata_hash`. It is producer-asserted. A null model means the Decision Record had no model version.
