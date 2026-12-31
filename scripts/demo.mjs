import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { DEMO_LINES } from "../apps/approve/src/demo-copy.ts";

if (!existsSync("node_modules")) {
  console.error("Run npm install in this folder first, then npm run approve.");
  process.exit(1);
}

console.log(DEMO_LINES.join("\n"));
console.log("");

const child = spawn(
  "npm",
  ["run", "dev", "-w", "@gatepass/approve", "--", "--host", "127.0.0.1", "--port", "4177", "--strictPort"],
  { stdio: "inherit" },
);

function stop() {
  child.kill("SIGTERM");
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
