# Canonical differential migration report

Date: 2026-12-19.
Environment: Node 22 on the private integration branch.
Compared: legacy sorted-key canonical JSON from main (`legacy-sorted-json`, depth limit 8) against RFC 8785 JCS (depth limit 64).

New records use JCS. A record whose bytes differ remains verifiable only through the explicit verifier path labeled `canon: "legacy-sorted-json"`. There is no silent fallback.

## Counts

| Class | Count |
| --- | --- |
| identical bytes | 179 |
| different bytes | 0 |
| accepted by JCS only | 3 |
| accepted by legacy only | 1 |
| rejected by both | 2 |
| skipped (not JSON) | 1 |

## Findings

No fixture in this repository produced different canonical bytes. Existing signed records whose payloads stay inside the shared accepted set remain verifiable under JCS.

Accepted-by-one-only cases are the known split: depth 9 through 64 is JCS-only, and lone surrogates are legacy-only. Depth 8 is accepted by both. Depth 65 is rejected by both.

## Non-identical rows

| Path | Class | Detail |
| --- | --- | --- |
| gatepass-verify/schema/result.v1.json | jcs_only | too_deep |
| spec/vectors/canonical.json | rejected_by_both | bad_key; bad_key |
| edge/depth-9 | jcs_only | too_deep |
| edge/depth-64 | jcs_only | too_deep |
| edge/depth-65 | rejected_by_both | too_deep; too_deep |
| edge/lone-surrogate | legacy_only | lone_surrogate |
