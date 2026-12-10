# Evidence bundle

7 December 2026. `gatepass evidence` writes one directory a reviewer can check offline. The desk in this command is the synthetic sample. There are no customers in it.

```bash
npm run gatepass -- evidence --agent drafter-02 --from 2026-10-28 --to 2026-10-28 --out /tmp/gatepass-evidence
```

The directory answers five questions:

| File | Question |
| --- | --- |
| `owner.json` | Who owns the agent? |
| `scope.json` | What may the agent do? The playbook and the signed permit. |
| `agent.json` | Which agent is this? |
| `revocations.json` | How is it stopped? |
| `activity.json` | What did it do? The Decision Record chain and the SEP-2848 outcome entries in the date window. |

`receipts/` holds a DSSE decision receipt and a COSE_Sign1 decision receipt for each record in the window, and both bindings of the outcome receipt. `finra-columns.json` reuses the BD/RIA field map from [docs/DECISION_RECORD.md](../../docs/DECISION_RECORD.md), including the Rule 3260 row. `regulator-columns.json` is the same five questions with no rule citation. Neither file is a certification, a 17a-4 opinion, a FINRA 3110 program, or a FINRA 3260 program.

`manifest.json` lists the SHA-256 of every file except itself and `MANIFEST.sha256`. `MANIFEST.sha256` is the SHA-256 of `manifest.json`. The shipped copy is [fixtures/sample-bundle](fixtures/sample-bundle). A fresh run writes the same bytes.

The date window filters revocations, decisions, and outcomes. Owner, scope, and identity stay in the bundle so the five questions still have a file when the window is empty.
