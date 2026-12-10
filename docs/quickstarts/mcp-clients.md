# MCP clients

Checked 9 Nov 2026 against [Cursor MCP](https://cursor.com/docs/mcp), [Cursor help](https://cursor.com/help/customization/mcp), and the Claude Desktop config notes summarized from the app's Developer settings path. No client was launched. The npm name is `gatepass-mcp`. The package is private and is not on npm.

From this repo, print the same JSON with:

```bash
npm run mcp-proxy -- config
```

The install line, once the package is published:

```bash
npx gatepass-mcp -- node your-mcp-server.js
```

Replace `node` and `your-mcp-server.js` with the server you already run. The proxy asks before risky names and before tools whose inputs move money. A person approves on the page printed to the terminal. A second call sends the same arguments and no approval fields. Those fields are refused.

## Claude Desktop

File on macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`. File on Windows: `%APPDATA%\Claude\claude_desktop_config.json`. Quit the app fully after saving. The notes for that file do not use a `type` field.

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

## Cursor

File: `.cursor/mcp.json` in the project, or `~/.cursor/mcp.json` for every project. The field table at cursor.com/docs/mcp lists `type` as required for stdio. The shorter help example omits it. Include `type`.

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

## VS Code

File: `.vscode/mcp.json`. The public notes use a `servers` key. I did not run VS Code.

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

## Claude Code

File: `.mcp.json` in the project. I did not run Claude Code.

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
