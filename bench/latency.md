# Latency report

Measured 2026-12-19. Node v22.24.0. CPU Intel(R) Xeon(R) Processor. Commit 426e1a8241a6996fd8aabe29d857ffb408407a98.
Command: `npm run bench:latency -- --backend noble,node-crypto --samples 100000`.

Baseline Measured Nov 11, 2026: gated non-risky p50 9.6 to 9.9 ms; Ed25519 verify @noble/ed25519 1.549 ms vs node:crypto 0.121 ms.
Target: verify-only p99 under 1 ms in Node; gated automated path p50 clearly below 9.6 ms.

| Scenario | Backend | Durability | Samples | Warmup | p50 ms | p95 ms | p99 ms | p99.9 ms | max ms | throughput/s | Label |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| verify-only | noble | n/a | 100000 | 1000 | 1.3083 | 1.7262 | 2.3913 | 4.1163 | 18.0190 | 730.8 | Measured |
| verify-only | node-crypto | n/a | 100000 | 1000 | 0.1048 | 0.1112 | 0.1181 | 0.1914 | 15.1251 | 9301.4 | Measured |
| atomic-spend | sqlite | wal | 5000 | 1000 | 0.0274 | 0.0440 | 0.0709 | 3.6185 | 3.9178 | 25310.8 | Measured |
| gated-allow | node-crypto | memory | 2000 | 1000 | 0.6311 | 0.8550 | 2.8058 | 3.5589 | 3.9823 | 1457.3 | Measured |
| gated-approved | node-crypto | memory | 2000 | 1000 | 0.8533 | 1.4388 | 4.4288 | 7.1625 | 8.6917 | 1017.4 | Measured |

Target met: node-crypto verify-only p99 0.1181 ms is under 1 ms.

Gated allow path p50 0.6311 ms compared with the Nov 11 baseline of 9.6 to 9.9 ms. Difference versus 9.6 ms: -8.9689 ms.
Target met: gated allow p50 0.6311 ms is below 9.6 ms.
Gated approved path p50 0.8533 ms, p95 1.4388 ms, p99 4.4288 ms, p99.9 7.1625 ms. Human approval wait is not included.
Gated samples are 2000 after 1000 warmup calls. Verify-only samples remain 100000.
