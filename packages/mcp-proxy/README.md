# gatepass-mcp

GatePass is a free approval gate for a tool call. This package wraps an MCP server you already run. Risky tools, and tools whose inputs move money, wait until a person approves the exact arguments on a page on this computer. The record binds those arguments, the resolved file path, and a hash of the tool definition. If the path resolves somewhere else, or the tool definition changes, the call is not forwarded. A person can sign one mandate instead, scoped to tools, an amount cap, a count, and an expiry. Each finished call gets a signed record and one link to the free check page. No account.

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
npx gatepass-mcp --no-default-deny -- node your-mcp-server.js
npx gatepass-mcp --passkey-only -- node your-mcp-server.js
npx gatepass-mcp --policy policy.json -- node your-mcp-server.js
```

`config` also prints Cursor, VS Code, and Claude Code. Those snippets were not launched in the apps.

`--risky` replaces the default list: `issue_refund`, `refund_order`, `transfer_funds`, `send_wire`, `create_transfer`, `send_payment`. A tool is also held when its schema or its arguments move money. A read is not held, including GET, list, retrieve, and `readOnlyHint`. A generic write is read from its method and path. If that target cannot be classified, the call waits. A destructive tool waits unless the policy sets `destructiveHold` to false. `--default-deny` asks before every tool that is not a read and is not named in `--quiet`. A tool the gate has not classified is held. The gate reads the tool list itself at startup and when the server says the list changed. `--passkey-only` accepts a passkey and rejects the key file. Recommended when a tool moves money. The key file stays the default.

`--policy` points at a JSON file of thresholds, budgets, and two-person amounts. The default file is `policy/default.json` in this package. A file that does not parse fails closed: thresholds and budgets stay off, and consequential calls wait. One budget approval can cover later calls in its window, up to the count and the sum. Each of those calls still has its own record, and the record names the budget record. Above the configured amount, the record must carry a signature from each distinct key.

```bash
npx gatepass-mcp evidence --from 2026-11-01 --to 2026-11-17 --out ./evidence
npx gatepass-mcp conformance
```

`evidence` writes `records.json`, `summary.json`, and `report.html` for a date range. The HTML is static. It names who approved what, the amounts, denials, revocations, and the policy version. Check a record offline with `npx gatepass-verify verify record.json --args args.json`. Version 2 binds the hash to the original arguments. `caseRef` stays on the record and is not part of that hash. Version 1 records still verify. If you omit `caseRef`, the checker adds the value printed on the record and tries again.

`conformance` runs scenarios S1 to S18. `--adapter file.js` loads `createAdapter` so another gate can run the same scenarios.

Every error says what went wrong and the next command.

## What a risky call does

1. The first call does not run the tool. The tool result has no approval secret.
2. A page opens on this computer, and the link is printed on stderr. A person approves or denies the exact arguments there.
3. Call the same tool again with the same arguments. Approve forwards only when the page decision matches, the challenge is under 5 minutes old, and the approval has not been used.
4. A passkey signs the action hash. The key created on first run is the fallback, stored so only this user can read it. The record says which one signed.
5. An approval sent on the tool call is refused and logged. The tool is not run.
6. A gate error, a bad field, or an oversized argument denies the call. It is not forwarded.
7. The server process is started with the command and arguments as an array. The shell is not used.

Argument values are not written to stderr. The approval page shows the arguments the person is signing.

## Verify

`https://verify.usegatepass.com/#gp=` plus the record. The check runs in the browser. No account. Valid, Invalid, Held, and Revoked are explained on that page. Sample records say Sample. The sample key is not a production signer.

## Limits

Do not use the sample key for a live payment. There are no customers and no certification. MIT, same as the repo. Counsel has not reviewed that choice.
