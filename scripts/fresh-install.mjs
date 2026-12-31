import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tarball = process.argv[2];
if (!tarball) {
  console.error("Usage: node scripts/fresh-install.mjs <gatepass-mcp.tgz>");
  process.exit(2);
}

const listed = spawnSync("tar", ["-tzf", tarball], { encoding: "utf8" });
if (listed.status !== 0) {
  console.error(listed.stderr);
  process.exit(listed.status ?? 1);
}
const names = listed.stdout.split("\n").filter(Boolean);
const banned = names.filter((name) => name.startsWith("package/src/") || name.includes(".env") || (name.endsWith(".ts") && !name.endsWith(".d.ts")));
if (banned.length > 0) {
  console.error(`Tarball shipped files outside the allowlist:\n${banned.join("\n")}`);
  process.exit(1);
}
for (const required of ["package/package.json", "package/README.md", "package/bin/gatepass-mcp.js", "package/dist/cli.js"]) {
  if (!names.includes(required)) {
    console.error(`Tarball is missing ${required}`);
    process.exit(1);
  }
}

const dir = mkdtempSync(join(tmpdir(), "gatepass-fresh-"));
const server = join(dir, "server.js");
writeFileSync(
  server,
  `import { createInterface } from "node:readline";
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  if (msg.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "fresh", version: "0" } } }) + "\\n");
  } else if (msg.method === "tools/list") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "issue_refund", description: "Sample refund.", inputSchema: { type: "object", properties: {} } }] } }) + "\\n");
  } else if (msg.id !== undefined) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: {} }) + "\\n");
  }
});
`,
);

function run(command, args, options = {}) {
  const started = Date.now();
  const result = spawnSync(command, args, { cwd: dir, encoding: "utf8", timeout: 60_000, ...options });
  const elapsed = Date.now() - started;
  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error(result.stdout);
    console.error(result.stderr);
    console.error(`${command} ${args.join(" ")} failed in ${elapsed}ms`);
    process.exit(result.status ?? 1);
  }
  return { ...result, elapsed };
}

try {
  run("npm", ["install", "--no-fund", "--no-audit", tarball]);
  const first = run("npx", ["gatepass-mcp"]);
  if (first.elapsed > 60_000) {
    console.error("First run took longer than 60 seconds.");
    process.exit(1);
  }
  const output = first.stdout;
  if (!output.includes("Sample refund") || !output.includes("Nothing was sent")) {
    console.error(output);
    console.error("First run did not explain the Sample refund.");
    process.exit(1);
  }
  const links = output.match(/https:\/\/verify\.usegatepass\.com\/#gp=[A-Za-z0-9_-]+/g) ?? [];
  if (links.length !== 1) {
    console.error(output);
    console.error(`Expected one verify link, saw ${links.length}.`);
    process.exit(1);
  }
  if (output.includes("\u2014") || /\bdemo\b/i.test(output)) {
    console.error("First run used a dash or the word demo.");
    process.exit(1);
  }
  const config = run("npx", ["gatepass-mcp", "config"]);
  if (!config.stdout.includes("claude_desktop_config.json") || !config.stdout.includes("gatepass-mcp")) {
    console.error(config.stdout);
    process.exit(1);
  }
  const help = run("npx", ["gatepass-mcp", "--help"]);
  if (!help.stderr.includes("npx gatepass-mcp") || !help.stderr.includes("Examples:")) {
    console.error(help.stderr);
    process.exit(1);
  }
  const proxy = spawnSync("npx", ["gatepass-mcp", "--", process.execPath, server], {
    cwd: dir,
    encoding: "utf8",
    input: `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })}\n`,
    timeout: 20_000,
  });
  if (proxy.status !== 0 || !proxy.stdout.includes("fresh")) {
    console.error(proxy.stdout);
    console.error(proxy.stderr);
    console.error("The README proxy command did not start.");
    process.exit(proxy.status || 1);
  }
  const packed = JSON.parse(readFileSync(join(dir, "node_modules", "gatepass-mcp", "package.json"), "utf8"));
  if (packed.private === true || packed.name !== "gatepass-mcp") {
    console.error("Packed package name changed or the package is still private.");
    process.exit(1);
  }
  console.log(`fresh install ok in ${first.elapsed}ms`);
  console.log(links[0]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
