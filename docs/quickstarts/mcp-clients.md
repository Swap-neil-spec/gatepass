# MCP clients

Checked 9 Nov 2026 against [Cursor MCP](https://cursor.com/docs/mcp), [Cursor help](https://cursor.com/help/customization/mcp), and the Claude Desktop config notes summarized from the app's Developer settings path. No client was launched.

Claude Desktop and Cursor both start a local server with `command` and `args`.

Claude Desktop file:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Quit Claude Desktop fully after saving. The notes for that file do not use a `type` field.

Cursor file: `.cursor/mcp.json` in the project, or `~/.cursor/mcp.json` for every project. The field table at cursor.com/docs/mcp lists `type` as required for stdio. The shorter help example omits it. Include `type`.

```json
{
  "mcpServers": {
    "gated": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@gatepass/mcp-proxy", "--", "node", "your-mcp-server.js"]
    }
  }
}
```

Drop `"type": "stdio"` for the Claude Desktop file. `@gatepass/mcp-proxy` is a placeholder and is not on npm. From this repo, print the same JSON with:

```bash
npm run mcp-proxy -- config
```

Replace `node` and `your-mcp-server.js` with the server you already run. The proxy asks before the risky names in the default list. A second call must send the same arguments plus `gatepassDecision` and `gatepassActionHash`.

Other clients that launch a local stdio server can use the same command and args. VS Code's `.vscode/mcp.json` uses a `servers` key in the public config notes I read. I did not run VS Code. Claude Code's project file is `.mcp.json` with an `mcpServers` key, from the same notes. I did not run Claude Code.
