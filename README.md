# GatePass

GatePass is a free approval gate for a tool call. It signs a record anyone can check with one link. No account.

## Install

Node 20 or newer. Package `gatepass-verify`, version 0.1.0.

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

`--sample` prints a sample Decision Record. Add `--out record.json` to write a file. `verify` checks that file. `--args args.json` checks the original tool arguments. `--require-active` exits non-zero when the record is revoked.

The package is private and is not on npm yet, so this command does not resolve from the registry until it is published. Do not publish it from this repo.

## Claude Desktop

Paste this into `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS, or `%APPDATA%\Claude\claude_desktop_config.json` on Windows. Quit Claude Desktop fully, then open it again.

```json
{
  "mcpServers": {
    "gated": {
      "command": "npx",
      "args": ["-y", "gatepass-mcp", "--", "node", "your-mcp-server.js"]
    }
  }
}
```

Replace `node` and `your-mcp-server.js` with the MCP server you already run. Checked 9 Nov 2026. This snippet was not launched in Claude Desktop.

## What you'll see

```text
GatePass just walked through a Sample refund on this computer. Nothing was sent.
The signer is the public sample key. Do not use it for a live payment.

What happened
1. A refund of 12.50 USD on order ORD-1001 was stopped. On a live run, a page opens on this computer and a person approves those exact arguments. This Sample run records that approval with the public sample key.
2. The person approved. The Sample refund server ran. Nothing was sent.
3. A second Sample refund, 4.00 USD on ORD-1002, was denied. The Sample refund server was not called.
4. The approved record was held. A later check says Revoked. The earlier signature still matches. The authority does not stand.

Open this link to check the held record. No account. The check runs in the browser.
https://verify.usegatepass.com/#gp=...

Next: npx gatepass-mcp config
```

The real command prints one full link in place of the shortened one above.

## Other commands

```bash
npx gatepass-mcp --help
npx gatepass-mcp config
npx gatepass-mcp hold record.json
npx gatepass-mcp -- node your-mcp-server.js
```

`config` prints Claude Desktop, Cursor, VS Code, and Claude Code snippets. Cursor's field table lists `type` as required for stdio, so that snippet adds `"type": "stdio"`. These snippets were not launched in those apps.

`--risky tool_a,tool_b` replaces the default risky list. A tool is also held when its schema or its arguments move money: amount, currency, payee, recipient, iban, account, or a write to refunds, payouts, transfers, charges, payment intents, or a bank account. A read is not held. That includes GET, list, retrieve, and a `readOnlyHint` annotation. A generic write such as `stripe_api_write` is classified from the method and path. If that target cannot be classified, the call waits. A destructive tool, by `destructiveHint` or by a name such as `delete_repo` or `drop_table`, waits unless the policy turns that off. `--default-deny` asks before every tool that is not a read and is not named in `--quiet`. A tool the gate has not classified is held. The gate reads the tool list itself when it starts, and again when that list changes. `--passkey-only` accepts a passkey and rejects the key file. That is the recommended setting when a tool moves money. The key file stays the default, so the first command stays one step.

`--policy policy.json` loads thresholds, a rolling budget, and the amount that needs two different keys. The file is checked before any call. If it cannot be parsed, money and destructive calls wait, and thresholds and budgets stay off. A budget approval is a separate choice on the approval page. Later calls inside that window each get their own record, and that record points at the budget record. An amount at or above the policy line needs that many distinct keys. The same key cannot sign twice.

```bash
npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence
npx gatepass-mcp conformance
```

`evidence` writes `records.json`, `summary.json`, and `report.html` for the dates you name. The HTML lists who approved what, the amounts, the denials, the revocations, and the policy version in force. `conformance` runs scenarios S1 to S18 against this gate. Another gate can run the same scenarios by exporting `createAdapter` from a module and passing `--adapter that-file.js`.

Default risky tools: `issue_refund`, `refund_order`, `transfer_funds`, `send_wire`, `create_transfer`, and `send_payment`.

If a command fails, the message says what went wrong and the next command to run.

## What a risky call does

1. The first `tools/call` does not run the tool. It does not return anything a caller can use to approve.
2. GatePass opens a page on this computer, or prints the link on stderr. The link carries a secret the tool result never includes.
3. A person approves or denies the exact arguments on that page. A passkey signs the action hash. If a passkey is not available, the key created on first run signs it. That key is stored so only this user can read it.
4. Call the same tool again with the same arguments. Approve forwards only when that page decision matches, the challenge is under 5 minutes old, and the approval has not been used.
5. Deny does not forward the call. A changed amount, account, or reference does not match.
6. An approval sent on the tool call is refused and logged. The tool is not run.

The proxy speaks MCP on stdin and stdout. The approval link goes to stderr. Argument values are not written to stderr.

A live approval is signed by the passkey or the key on this computer. The public sample key is only for the Sample run above. The record says which method signed it.

## Verify

The link is `https://verify.usegatepass.com/#gp=` plus the record. The check runs in the browser. The fragment is not sent to a server. No account.

To check a record against the original tool arguments, with no network:

```bash
npx gatepass-verify --sample
npx gatepass-verify verify record.json --args args.json
```

Version 2 records bind `rawArgsHash` and `argsHash` to the canonical JSON of those arguments. `caseRef` is metadata on the record. It is not part of the argument hash. Pass the arguments the tool was called with. Do not add `caseRef` yourself.

A version 1 record hashed the arguments after the gate copied `caseRef` into them. The checker still accepts those records. If the arguments you pass omit `caseRef`, it tries once more with the `caseRef` already printed on the record.

The action hash is the SHA-256 of canonical JSON for `{ "v": 1, "firmId", "agentId", "permitId", "tool", "args" }`. `args` is the same object used for `rawArgsHash` on a version 2 record.

Valid means the signature matches and the record is not revoked. Invalid means the signature does not match, the link cannot be read, or the record is outside its time. Held means a person held a Valid record, and the next check says Revoked. Revoked means the signature still matches and the authority does not stand.

A record signed by the public sample key says Sample. That key is not a production signer.

`npm run verify` in this repo serves the same check at http://127.0.0.1:4173/ . This repo does not deploy the page.

## Hold

```bash
npx gatepass-mcp hold record.json
```

Hold runs only when the record checks as Valid. It appends a revoke link. It does not rewrite the earlier signature. A Tampered record, a Rejected record, and a record that is already Revoked are refused.

## What is different

Other free MCP gates exist, including Vaikora Guard, Cordon, and QuilrAI. A gate that asks a person before a risky call is not unique. GatePass adds the signed record: a file that leaves the process, checks on a free page with no account, and can be held only while that check says Valid.

The kit still denies the money, delete, and permission effects. An approved refund or transfer is recorded as a send (`would_have_sent`), then forwarded. That result is the approval. It is not a bank confirmation.

## From this repo

```bash
npm install
npm test
npm run quickstart
npm run mcp-proxy -- config
```

Framework notes are in [docs/quickstarts/README.md](docs/quickstarts/README.md). A release checklist is in [docs/READINESS.md](docs/READINESS.md).

## Limits

This repo is private. There are no customers and no certification. Tool names in a record must match `[a-z0-9_]{2,64}`. Other names are refused and are not forwarded. MIT, same as the rest of the repo. Counsel has not reviewed that choice.

More of the format is in [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md) and [docs/SPEC.md](docs/SPEC.md). The proxy notes are in [packages/mcp-proxy/README.md](packages/mcp-proxy/README.md).
