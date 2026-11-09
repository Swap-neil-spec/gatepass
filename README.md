# GatePass

GatePass is the Record of Trust for an agent tool call: a free drop-in approval gate that signs a portable Decision Record anyone can verify.

The gate is the way in. The record is the thing you can share. A counterparty, an auditor, or a teammate opens one link and checks the signature. No account.

## Install

This package is not on npm. The name is `gatepass-mcp`. The package is private. Do not publish it.

From this repo:

```bash
npm install
npm run mcp-proxy -- -- node your-mcp-server.js
```

The install line:

```bash
npx gatepass-mcp -- node your-mcp-server.js
```

That command does not resolve while the package stays private. Replace `node` and `your-mcp-server.js` with the MCP server you already run.

`npm run mcp-proxy -- config` prints the Claude Desktop, Cursor, VS Code, and Claude Code snippets. Claude Desktop reads `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and `%APPDATA%\Claude\claude_desktop_config.json` on Windows. Cursor reads `.cursor/mcp.json` or `~/.cursor/mcp.json`. Checked 9 Nov 2026. These snippets were not launched in either app.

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

Cursor's field table lists `type` as required for stdio, so the Cursor snippet adds `"type": "stdio"`. The shorter Cursor help example omits it.

## First run

One command. Sample data. Nothing is sent.

```bash
npm run quickstart
```

You will see a challenge for a Sample refund of 12.50 USD on `ORD-1001`, an approval of those exact arguments, a denial of a second Sample refund, and a hold of the approved record. Each finished step prints:

```text
Verify: https://verify.usegatepass.com/#gp=...
Local: http://127.0.0.1:4173/#gp=...
```

A transcript of one run is [docs/assets/quickstart-first-run.txt](docs/assets/quickstart-first-run.txt). It is the command output.

Three short lines sit on each record, one each for ops, the engineer, and the approver. They restate the tool, the action hash, and who can hold it. They do not detect anything new.

## Verify

The `Verify:` link is the free public check page. The record rides in the `#gp=` fragment. The page reads it in the browser. No account. A matching signature says Valid. A changed byte says Tampered and the page withholds the facts. A record that names the same party as requester and approver says Rejected.

`Local:` is the same check on this laptop. `npm run verify` serves it at http://127.0.0.1:4173/ . This repo does not deploy the page.

The signer in the first run is the public sample key in `@gatepass/kit`. Anyone can rebuild it. Do not use it for a live payment.

## Hold

```bash
npm run mcp-proxy -- hold record.json
```

Hold runs only when the record checks as Valid. It appends a revoke link. It does not rewrite the earlier signature. A Tampered record, a Rejected record, and a record that is already Revoked are refused.

## What is different

Other free MCP gates exist, including Vaikora Guard, Cordon, and QuilrAI. A gate that asks a person before a risky call is not unique. GatePass adds the Decision Record: a signed file that leaves the process, checks on a free page with no account, and can be held only while that check says Valid.

Risky tools in the default list are `issue_refund`, `refund_order`, `transfer_funds`, `send_wire`, `create_transfer`, and `send_payment`. That is a name list, not a detector. `--risky` replaces it. The kit still denies the money, delete, and permission effects. An approved refund or transfer is recorded as a send (`would_have_sent`), then forwarded. That result is the approval. It is not a bank confirmation.

## Roadmap

Later, if Neil opens it: hosted signing, a revocation registry, retention, and approvals for teams whose agents move money. Nothing in this repo is for sale.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). `npm test` is the check. Framework notes are in [docs/quickstarts/README.md](docs/quickstarts/README.md). Each one says whether that SDK was installed here.

## Limits

This repo is private. There are no customers and no certification. Tool names in a Decision Record must match `[a-z0-9_]{2,64}`. Other names are refused and are not forwarded. MIT, same as the rest of the repo. Counsel has not reviewed that choice.

More of the format is in [docs/DECISION_RECORD.md](docs/DECISION_RECORD.md) and [docs/SPEC.md](docs/SPEC.md). The proxy package notes are in [packages/mcp-proxy/README.md](packages/mcp-proxy/README.md).
