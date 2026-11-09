# gatepass-mcp

GatePass is a free approval gate for an agent tool call. This package wraps an MCP server you already run. Tools on the risky list wait until a person approves the exact arguments. Each finished call gets a signed record and one link to the free check page. No account.

The npm name is `gatepass-mcp`. This package is private and is not published. Do not publish it.

## First run

```bash
npx gatepass-mcp
```

One command. No flags. A Sample refund of 12.50 USD on order ORD-1001 is approved, a second Sample refund is denied, and the approved record is held. Nothing is sent. The output explains that in plain language and prints one verify link.

The signer is the public sample key. Do not use it for a live payment.

## Claude Desktop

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

File on macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`. File on Windows: `%APPDATA%\Claude\claude_desktop_config.json`. Quit the app fully after saving. Replace `node` and `your-mcp-server.js` with the server you already run. Checked 9 Nov 2026. This snippet was not launched in the app.

## Commands

```bash
npx gatepass-mcp --help
npx gatepass-mcp config
npx gatepass-mcp hold record.json
npx gatepass-mcp -- node your-mcp-server.js
npx gatepass-mcp --default-deny --quiet read_balance -- node your-mcp-server.js
```

`config` also prints Cursor, VS Code, and Claude Code. Those snippets were not launched in the apps.

`--risky` replaces the default list: `issue_refund`, `refund_order`, `transfer_funds`, `send_wire`, `create_transfer`, `send_payment`. `--default-deny` asks before every tool not named in `--quiet`.

Every error says what went wrong and the next command.

## What a risky call does

1. The first call does not run the tool. It returns an action hash and a nonce.
2. The second call sends the same arguments plus `gatepassDecision`, `gatepassActionHash`, and `gatepassNonce`.
3. Approve forwards only when the hash and nonce match, the challenge is under 5 minutes old, and the approval has not been used.
4. A gate error, a bad field, or an oversized argument denies the call. It is not forwarded.
5. Those three `gatepass` fields are removed before your server sees the call.
6. The server process is started with the command and arguments as an array. The shell is not used.

Argument values are not written to stderr. The tool result still shows the arguments so a person can approve the exact call.

## Verify

`https://verify.usegatepass.com/#gp=` plus the record. The check runs in the browser. No account. Valid, Invalid, Held, and Revoked are explained on that page. Sample records say Sample. The sample key is not a production signer.

## Limits

Do not use the sample key for a live payment. There are no customers and no certification. MIT, same as the repo. Counsel has not reviewed that choice.
