import { PACKAGE_NAME } from "./names.js";

const SERVER_ARGS = ["-y", PACKAGE_NAME, "--", "node", "your-mcp-server.js"];

/** Claude Desktop local server shape. Checked 9 Nov 2026. The docs do not use a type field. */
export function claudeDesktopConfig(): unknown {
  return {
    mcpServers: {
      gated: {
        command: "npx",
        args: SERVER_ARGS,
      },
    },
  };
}

/**
 * Cursor local server shape. Checked 9 Nov 2026 against cursor.com/docs/mcp.
 * That page lists type as required for stdio. The shorter help example omits it.
 * This snippet includes type so it matches the field table.
 */
export function cursorConfig(): unknown {
  return {
    mcpServers: {
      gated: {
        type: "stdio",
        command: "npx",
        args: SERVER_ARGS,
      },
    },
  };
}

export function configText(): string {
  return [
    `Package name ${PACKAGE_NAME} is a placeholder. Neil has not approved a public npm name. This package is not published. Replace node and your-mcp-server.js with the MCP server you already run.`,
    "",
    "Claude Desktop. File on macOS: ~/Library/Application Support/Claude/claude_desktop_config.json",
    "Claude Desktop. File on Windows: %APPDATA%\\Claude\\claude_desktop_config.json",
    "Quit Claude Desktop fully after saving. Checked 9 Nov 2026. This snippet was not launched in the app.",
    JSON.stringify(claudeDesktopConfig(), null, 2),
    "",
    "Cursor. File: .cursor/mcp.json in the project, or ~/.cursor/mcp.json for every project.",
    "Checked 9 Nov 2026 against cursor.com/docs/mcp. This snippet was not launched in Cursor.",
    JSON.stringify(cursorConfig(), null, 2),
    "",
    "Other MCP clients that launch a local stdio server use the same command and args.",
    "VS Code's .vscode/mcp.json uses a servers key in current docs. I did not run VS Code.",
    "",
  ].join("\n");
}
