import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(root, "../..");

function build(workspace) {
  const result = spawnSync("npm", ["run", "build", "-w", workspace], {
    cwd: repo,
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

build("@gatepass/verify");
build("@gatepass/signup");

const copies = [
  [resolve(root, "../verify/dist"), resolve(root, "dist/_hosts/verify")],
  [resolve(root, "../signup/dist"), resolve(root, "dist/_hosts/signup")],
];

for (const [source, target] of copies) {
  if (!existsSync(source)) {
    console.error("Missing build output " + source);
    process.exit(1);
  }
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true });
  for (const name of ["_headers", "_redirects"]) {
    rmSync(resolve(target, name), { force: true });
  }
}
