# @gatepass/kit

Permit, approve, signed receipt, revoke. The library sits in front of a consequential tool call. It does not run the tool.

Licence is MIT, same as the repo. Counsel has not reviewed that choice. The package is not published yet.

## Install

From this repo:

```bash
npm install
```

The workspace name is `@gatepass/kit`. Tests:

```bash
npm test -w @gatepass/kit
```

## Ten-line shape

```ts
import { readFileSync } from "node:fs";
import { parsePolicy, issuePermit, evaluate, demoPrivateKey } from "@gatepass/kit";

const policy = parsePolicy(JSON.parse(readFileSync("policy/default.json", "utf8")));
const permit = issuePermit({
  id: "pm_demo_read", firmId: "firm_demo_bd", agentId: "scout-01",
  taskClass: "read", tools: ["read_case"],
  issuedAt: "2026-10-28T14:00:00.000Z", expiresAt: "2026-11-03T22:00:00.000Z",
  privateKey: demoPrivateKey("firm"),
}, policy);
const decision = evaluate({
  now: "2026-10-28T18:02:14.000Z", policy, permit,
  action: { firmId: "firm_demo_bd", firmLabel: "Demo BD (synthetic)", agentId: "scout-01",
    agentRole: "scout", agentVersion: "v1.4", permitId: permit.id,
    tool: "read_case", args: { caseRef: "ACAT-1182" } },
});
// decision.outcome is "allow" for a standing read, "deny" for anything else by default
```

A send needs `issueApproval` from a key in the approver directory, then `issueReceipt`. A changed argument needs a new approval. `npm test` covers that path.

`wrapTool` is the same gate for one tool call, including the challenge and the playbook seat. The short wiring example is in [docs/INTEGRATIONS.md](../../docs/INTEGRATIONS.md).

## Policy is JSON

`policy/default.json` is the starter. `policy/tier.json` is the synthetic broker-dealer file the demo loads. Unknown tools deny. Delete, money, and permission effects cannot be set to standing. Sends and closes require a short approval. `close_transfer` accepts only boolean `true` as clearing confirmation. Advice phrases are a list in the file, not a model.

The `notes` field has to say the file is not legal advice. The parser rejects a policy that drops that line.

## Trust model, in plain words

The firm key signs the permit. Editing the tool list breaks the signature. The approver key signs one action hash. The auditor key signs the receipt. A counterparty checks the receipt without an account.

Deny wins. A missing permit, an unknown tool, a timeout, a bad signature, and an ambiguous scope are denials. An approval does not override a deny. Revoking the agent or the permit blocks approvals that have not run.

The demo seeds in `src/keys.ts` are public fixtures so the sample receipt can be rebuilt. They are not a firm secret. Do not reuse them. A receipt signed by that auditor key has to be marked synthetic.

Receipts carry authorization facts and hashes. They do not carry the draft text. If the signature fails, treat the payload as untrusted.
