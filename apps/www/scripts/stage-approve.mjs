import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "../approve/dist");
const target = resolve(root, "dist/approve");

rmSync(target, { recursive: true, force: true });
mkdirSync(resolve(root, "dist"), { recursive: true });
cpSync(source, target, { recursive: true });
