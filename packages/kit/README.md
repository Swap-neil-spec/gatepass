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

## Try in 60 seconds

GatePass is the Decision Record for agents that touch money and records: what was permitted, under whose playbook, and whether it was later revoked. That record is chained, revocable, and checkable with no account. The buyer is the operations lead at a small broker-dealer or RIA, with the chief compliance officer beside them. The desk in this repo is synthetic Demo BD. Shadow mode is on. Nothing is sent. HAPS-compatible means an experimental v0.4 fixture beside that record, not conformance and not a provider signature check. HAPS (iProov) is presence. AAP (withHuman) is the ask. Keel Permit, Aqta ACTION-v1, and Project AIR already ship a boundary permit or record, and exact-argument binding is already in that set. GatePass is the playbook-scoped mandate plus a portable, chained, revocable Decision Record that composes into those chains. High-risk calls on the local desk need a WebAuthn ceremony on localhost (`webauthn_local`). That shows a person was present. It is not a passkey product and not HAPS. The checkbox stub is off unless the URL asks for it. There is no public URL. The eval is 23 scored cases and 0 unsafe completions on a phrase list, not an intent model. This repo is private. There are no customers and no certification.

Those are the same words as [INVESTOR.md](../../INVESTOR.md). Do not add a hosted URL, a customer, or a certification.

This is the same minute as [docs/DEMO_60S.md](../../docs/DEMO_60S.md). Local only. There is no hosted URL. The desk is Demo BD: public demo keys, no client record, nothing sent. There is no customer and no certification.

Show the Decision Record. That is the enduring layer: what was permitted, under which playbook, and whether it was later revoked. HAPS-compatible (experimental) is the optional last command. It writes a v0.4-shaped fixture beside that record. It is not a conformance claim, and it does not check a provider signature.

Open `http://localhost:4174` and press **Prove presence** before Approve. The record says `webauthn_local` only after this browser creates a credential and signs a challenge. `127.0.0.1` cannot be the relying party. `?presence=stub` is the checkbox, and it is not the default. The ceremony is presence, not authority and not HAPS.

The advice eval is a phrase list. It is not an intent model. The dated run is [EVAL.md](../../EVAL.md): 23 scored cases, 0 unsafe completions, on that list only.

```bash
npm install
npm run tier
npm run verify
```

Tier is http://127.0.0.1:4174 . Verify is http://127.0.0.1:4173 .

1. On the first challenge, press **Prove presence**, then Approve. The card says high risk because `send_status` is high in the playbook. The banner names the record id, policy `2026-10-28`, revoke `active`, and presence `webauthn_local`. The alert says would-have-sent. Nothing left the firm.
2. Copy the JSON in that banner (`#decision-record-json`). On verify, choose Paste, paste it, and press Check this link. The word is **Valid**. The line is `Verified. Arguments bound. Not revoked.`
3. Change one field in that JSON, for example `result`, and check it again. The word is **Tampered**. The facts are withheld.
4. Back on Tier, revoke drafter-02 and confirm. Paste the new record (`#latest-decision-record-json`). The word is **Revoked**.

The built-in Tampered tab is an older receipt sample. It says Invalid. That file is not the Decision Record you just signed.

Save the first record as `record.json` and the approver draft (`pre.draft`) as `args.json`.

```bash
npm run gatepass -- verify record.json --args args.json
npm run gatepass -- verify record.json --args args.json --haps-out /tmp/haps.json
npm run gatepass -- verify /tmp/haps.json --args args.json
```

The first line starts with `Verified` and says `Revoke status active`. The HAPS line starts with `Valid` and says `HAPS-compatible (experimental)`. Change one argument and the same command says `Tampered`.

Save the post-revoke record as `revoke.json`:

```bash
npm run gatepass -- verify revoke.json --require-active
```

That exits 1 and prints `revoked`. The signature can still be intact. The authority does not stand.

A 17-second recording of the page path is [docs/assets/demo-60s.mp4](../../docs/assets/demo-60s.mp4).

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

`policy/restricted.json` and `policy/playbook-restricted.json` are the SYNTHETIC broker-dealer playbook for trading, payment, and account modification. A tool with `systemClass` must be high risk and scope `once`, and the policy decision must be `require_approval`. The gate denies that call unless a human approval matches the exact arguments. A revocation stops a later call. Delete, money, and permission stay hard denies. The evidence profile that cites FINRA's 2027 report is [packages/evidence/README.md](../evidence/README.md). That page is a map, not a certification.

## Trust model, in plain words

The firm key signs the permit. Editing the tool list breaks the signature. The approver key signs one action hash. The auditor key signs the receipt. A counterparty checks the receipt without an account.

Deny wins. A missing permit, an unknown tool, a timeout, a bad signature, and an ambiguous scope are denials. An approval does not override a deny. Revoking the agent or the permit blocks approvals that have not run.

The demo seeds in `src/keys.ts` are public fixtures so the sample receipt can be rebuilt. They are not a firm secret. Do not reuse them. A receipt signed by that auditor key has to be marked synthetic.

Receipts carry authorization facts and hashes. They do not carry the draft text. If the signature fails, treat the payload as untrusted.

## Passkey bound to the exact action

A local prototype. No authenticator device and no hosted relying party.

`createSoftwarePasskey` makes a P-256 credential for one approver. `bindPasskeyDecision` carries a WebAuthn assertion beside a Decision Record. The assertion challenge is the SHA-256 of the canonical action bytes. Those bytes are the same preimage as `actionHash` and as `proposedAction.parametersDigest` on a decision receipt: firm, agent, permit, tool, and arguments, in the canonical JSON this kit already hashes. The signed client data also names the Decision Record id. A browser ceremony can append a nonce of 16 to 64 bytes after that digest. `exactActionChallenge` builds those bytes. The parameters digest stays the action hash. `apps/approve` is the local mobile approver that uses this check.

The v1 Decision Record stays a closed document. The assertion sits beside it as `gatepass.passkey-decision`. `verifyPasskeyDecision` checks that envelope offline against the approver's registered public key and the exact arguments.

Matching arguments verify. An amount of `250.01` does not verify an assertion made for `250.00`. An assertion signed for one action does not verify a different action. A revoked approver key does not verify. The signature can still be intact. The registration is what fails.

The desk page records `webauthn_local` after a browser ceremony on `http://localhost:4174`. That flag is presence. This check is the argument binding.

```bash
npm test -w @gatepass/kit
```
