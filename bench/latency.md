# Latency report

Measured 2026-12-19. Node v22.24.0. CPU Intel(R) Xeon(R) Processor. Commit b931031b53d49d01e4b12e7f08047f15a5d8467f.
Command: `npm run bench:latency -- --backend noble,node-crypto --samples 100000`.

Baseline Measured Nov 11, 2026: gated non-risky p50 9.6 to 9.9 ms; Ed25519 verify @noble/ed25519 1.549 ms vs node:crypto 0.121 ms.
Target: verify-only p99 under 1 ms in Node; gated automated path p50 clearly below 9.6 ms.

| Scenario | Backend | Durability | Samples | Warmup | p50 ms | p95 ms | p99 ms | p99.9 ms | max ms | throughput/s | Label |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| verify-only | noble | n/a | 100000 | 1000 | 1.2991 | 1.5278 | 2.1136 | 2.7252 | 9.1986 | 750.1 | Measured |
| verify-only | node-crypto | n/a | 100000 | 1000 | 0.1050 | 0.1101 | 0.1180 | 0.1983 | 15.0917 | 9320.0 | Measured |
| atomic-spend | sqlite | wal | 5000 | 1000 | 0.0276 | 0.0450 | 0.0866 | 4.8636 | 5.4645 | 23385.9 | Measured |

Target met: node-crypto verify-only p99 0.1180 ms is under 1 ms.
Gated automated path p50 was not remeasured in this verify-only run against the Nov 11 in-process harness. That comparison remains the Measured Nov 11 baseline until a full gated-path run is recorded.
