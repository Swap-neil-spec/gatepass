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

## Profile finra-2027

```bash
npm run gatepass -- evidence --profile finra-2027 --agent pay_clerk_01 --from 2026-12-10 --to 2026-12-10 --out /tmp/gatepass-finra-2027
```

The desk is SYNTHETIC. The playbook is [packages/kit/policy/playbook-restricted.json](../kit/policy/playbook-restricted.json). One read is outside the restricted classes. A payment call, an account-instruction call, and an order call are denied when no human Decision Record approves them. The same payment arguments are then approved. A changed amount is rejected. A revocation stops a later payment call that uses the approved arguments. Nothing is sent.

`FINRA-2027.md` is the one-page summary. `finra-2027.json` is the machine crosswalk. Both are mapped to FINRA's 2027 Oversight Report effective practices. The quoted sentences are from the AI Agents subsection, 7 December 2026: [Artificial Intelligence: Continuing and Emerging Trends](https://www.finra.org/rules-guidance/guidance/reports/2027-finra-annual-regulatory-oversight-report/ai). The class `account_modification` is the report's "account modification". The report says to ensure AI cannot reach trading, payment, or account modification systems. This permit lists those tools so the four results can be checked. A flag is not that practice being met.

`finra-columns.json` is still written. The Rule 3260 row stays. The cybersecurity section of the same report describes deepfake audio and video. This bundle does not detect deepfakes. The profile is not a certification and not a FINRA program.

`manifest.json` lists the SHA-256 of every file except itself and `MANIFEST.sha256`. `MANIFEST.sha256` is the SHA-256 of `manifest.json`. The shipped copy is [fixtures/sample-bundle](fixtures/sample-bundle). A fresh run writes the same bytes.

The date window filters revocations, decisions, and outcomes. Owner, scope, and identity stay in the bundle so the five questions still have a file when the window is empty.
