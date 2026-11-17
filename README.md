# gatepass

`gatepass-verify/` is an offline verifier for authorization receipts. See `gatepass-verify/README.md`.

`apps/gates/` is a static view of consent gates, decision gates, and those same verdicts. Shared visual tokens and components live in `packages/ui`. See `DESIGN.md`. Approval and evidence pages are templates in that package, rendered to `apps/gates/approval.html` and `apps/gates/evidence.html`.
