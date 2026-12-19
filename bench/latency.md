# Latency report

Measured 2026-12-19. Node v22.24.0. CPU Intel(R) Xeon(R) Processor. Commit a72dbe5c3316d030700f38ae4ea9a56d309cb81f.
Command: `npm run bench:latency -- --backend noble,node-crypto --samples 100000`.

Baseline Measured Nov 11, 2026: gated non-risky p50 9.6 to 9.9 ms; Ed25519 verify @noble/ed25519 1.549 ms vs node:crypto 0.121 ms.
Target: verify-only p99 under 1 ms in Node; gated automated path p50 clearly below 9.6 ms.

| Scenario | Backend | Durability | Samples | Warmup | p50 ms | p95 ms | p99 ms | p99.9 ms | max ms | throughput/s | Label |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| verify-only | noble | n/a | 100000 | 1000 | 1.3417 | 1.5509 | 2.2932 | 2.7521 | 7.0737 | 724.4 | Measured |
| verify-only | node-crypto | n/a | 100000 | 1000 | 0.1049 | 0.1101 | 0.1270 | 0.1656 | 12.4374 | 9337.5 | Measured |
| atomic-spend | sqlite | wal | 5000 | 1000 | 0.0297 | 0.0511 | 0.0708 | 2.9385 | 4.6083 | 24333.0 | Measured |

Target met: node-crypto verify-only p99 0.1270 ms is under 1 ms.
Gated automated path p50 was not remeasured in this verify-only run against the Nov 11 in-process harness. That comparison remains the Measured Nov 11 baseline until a full gated-path run is recorded.
