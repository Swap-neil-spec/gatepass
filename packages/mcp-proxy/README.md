# gatepass-mcp

The npm name is `gatepass-mcp`. This package is private and is not published. Do not publish it. The `npx` line is the install shape. It does not resolve on npm while the package stays private.

GatePass is the Record of Trust for an agent tool call. This package wraps an MCP server you already run. Tools on the risky list wait until a person approves the exact arguments. Each finished call gets a signed Decision Record and a `#gp=` link to the free verify page at <https://verify.usegatepass.com>. No account.

Other free MCP gates exist. The difference here is the portable record: a signed file that leaves the process, checks on that page, and can be held only while the check says Valid.

## First run

One command. Sample data. Nothing is sent.

```bash
npm run quickstart
```

That script runs from the repo root. It challenges a Sample refund, approves those exact arguments, denies a second Sample refund, and holds the approved record. Each finished step prints a `Verify:` link.

## Run it from this repo

```bash
npm install
npm run mcp-proxy -- config
npm run mcp-proxy -- -- node your-mcp-server.js
```

`config` prints the Claude Desktop, Cursor, VS Code, and Claude Code snippets. The proxy speaks MCP on stdin and stdout. Notes, including the verify link, go to stderr. The tool result includes the same link.

## Install line

```bash
npx gatepass-mcp -- node your-mcp-server.js
```

Replace `node` and `your-mcp-server.js` with the server you already run. `--risky tool_a,tool_b` replaces the default risky list. It is a list, not a detector.

Default risky tools: `issue_refund`, `refund_order`, `transfer_funds`, `send_wire`, `create_transfer`, `send_payment`.

## MCP config

Checked 9 Nov 2026. These snippets were not launched in Claude Desktop or Cursor.

Claude Desktop reads `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and `%APPDATA%\Claude\claude_desktop_config.json` on Windows. Quit the app fully after saving. The published docs for that file do not use a `type` field.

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

Cursor reads `.cursor/mcp.json` in the project, or `~/.cursor/mcp.json` for every project. The field table at cursor.com/docs/mcp lists `type` as required for stdio. The shorter help example omits it. This snippet includes `type`.

```json
{
  "mcpServers": {
    "gated": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "gatepass-mcp", "--", "node", "your-mcp-server.js"]
    }
  }
}
```

VS Code reads `.vscode/mcp.json`. The public notes use a `servers` key. I did not run VS Code.

```json
{
  "servers": {
    "gated": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "gatepass-mcp", "--", "node", "your-mcp-server.js"]
    }
  }
}
```

Claude Code reads `.mcp.json` in the project. I did not run Claude Code.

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

## What a risky call does

1. The first `tools/call` does not run the tool. The result contains the arguments and an action hash.
2. Call the same tool again with those same arguments, `gatepassDecision` of `approve` or `deny`, and `gatepassActionHash` set to that hash.
3. Approve forwards the call only when the hash matches. A changed amount, account, or reference does not match, and the tool is not run.
4. Deny does not forward the call. The Decision Record result is `denied`.
5. A quiet tool is forwarded and recorded without a person. Its result is `recorded`.

The proxy adds `gatepassDecision` and `gatepassActionHash` to the listed schema of a risky tool so a strict client can send them. They are stripped before the upstream server sees the call.

## Verify

The stderr line `Verify:` is `https://verify.usegatepass.com/#gp=` plus the record. The check runs in the browser. No account. `Local:` is the same fragment on `http://127.0.0.1:4173/` from `npm run verify` in this repo. This package does not deploy the page.

A matching signature is Valid. A changed byte is Tampered and the page withholds the facts. Same-party approval is Rejected.

## Hold

```bash
npm run mcp-proxy -- hold record.json
```

Hold runs only when the record checks as Valid. It appends a revoke link. It does not rewrite the earlier signature. A Tampered record, a Rejected record, and a record that is already Revoked are refused.

The three lines above a record are a short summary for ops, the engineer, and the approver. They are not a new detector.

## Limits

The signing key in this package is the public sample key shipped in `@gatepass/kit`. Anyone can rebuild it. Do not use it for a live payment.

Tool names in a Decision Record must match `[a-z0-9_]{2,64}`. Other names are refused and are not forwarded.

The kit still denies the money, delete, and permission effects. This proxy records an approved refund or transfer as a send (`would_have_sent`). That result means these arguments were approved and the proxy forwarded the call. It is not a bank confirmation.

The `dist/` folder is the TypeScript emit (`npm run build -w gatepass-mcp`). It is not the runner. `@gatepass/kit` still loads TypeScript source inside this repo, so the bin runs through `tsx`, the same way `gatepass verify` does. This package stays private. Do not publish it. The kit is not published as JavaScript yet either.

MIT, same as the repo. Counsel has not reviewed that choice.
