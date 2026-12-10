import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runPrototype } from "../../packages/mcp-gatepass/src/prototype.ts";

const outDir = fileURLToPath(new URL("../../packages/mcp-gatepass/prototype/out/", import.meta.url));
const expectedPath = fileURLToPath(new URL("../../packages/mcp-gatepass/prototype/expected.txt", import.meta.url));
const { report, log } = await runPrototype(outDir);
process.stdout.write(`${log}\n\n${report}`);
const expected = readFileSync(expectedPath, "utf8").trim();
if (report.trim() !== expected) {
  process.stderr.write("The report does not match packages/mcp-gatepass/prototype/expected.txt\n");
  process.exit(1);
}
process.stdout.write("report matches packages/mcp-gatepass/prototype/expected.txt\n");
