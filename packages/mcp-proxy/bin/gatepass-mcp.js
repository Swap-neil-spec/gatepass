#!/usr/bin/env node
import { runCli } from "../dist/cli.js";

runCli(process.argv.slice(2)).then(
  (code) => {
    process.exit(code);
  },
  () => {
    process.stderr.write("gatepass-mcp failed.\nNext: npx gatepass-mcp --help\n");
    process.exit(1);
  },
);
