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

/** VS Code local server shape. The public notes use a servers key. I did not run VS Code. */
export function vsCodeConfig(): unknown {
  return {
    servers: {
      gated: {
        type: "stdio",
        command: "npx",
        args: SERVER_ARGS,
      },
    },
  };
}

/** Claude Code project file shape. I did not run Claude Code. */
export function claudeCodeConfig(): unknown {
  return {
    mcpServers: {
      gated: {
        command: "npx",
        args: SERVER_ARGS,
      },
    },
  };
}

const PASSKEY_ARGS = ["-y", PACKAGE_NAME, "--passkey-only", "--", "node", "your-mcp-server.js"];

export function passkeyOnlyConfig(): unknown {
  return {
    mcpServers: {
      gated: {
        command: "npx",
        args: PASSKEY_ARGS,
      },
    },
  };
}

export function configText(): string {
  return [
    `Package name ${PACKAGE_NAME} is not published. The package is private. Replace node and your-mcp-server.js with the MCP server you already run.`,
    "Money-moving teams should add --passkey-only so only a passkey can approve. The key file cannot approve in that mode. The key file stays the default, so the first command stays one step.",
    JSON.stringify(passkeyOnlyConfig(), null, 2),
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
    "VS Code. File: .vscode/mcp.json. The public notes use a servers key. I did not run VS Code.",
    JSON.stringify(vsCodeConfig(), null, 2),
    "",
    "Claude Code. File: .mcp.json in the project. I did not run Claude Code.",
    JSON.stringify(claudeCodeConfig(), null, 2),
    "",
  ].join("\n");
}
