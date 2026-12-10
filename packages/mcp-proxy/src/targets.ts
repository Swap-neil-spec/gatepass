import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import type { ResolvedTarget } from "@gatepass/kit";

const PATH_KEYS = new Set(["path", "file", "filepath", "filename", "target", "dest", "destination", "cwd", "directory", "dir"]);

export function resolveArgTargets(args: Record<string, unknown>, root = process.cwd()): ResolvedTarget[] {
  const found: ResolvedTarget[] = [];
  collect(args, "", 0, root, found);
  found.sort((left, right) => left.key.localeCompare(right.key) || left.input.localeCompare(right.input));
  return found;
}

function collect(value: unknown, prefix: string, depth: number, root: string, found: ResolvedTarget[]): void {
  if (depth > 2 || !value || typeof value !== "object" || Array.isArray(value)) return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const normal = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    const name = prefix ? `${prefix}.${normal}` : normal;
    if (typeof child === "string" && PATH_KEYS.has(normal) && !child.includes("://") && !child.includes("\0")) {
      found.push({ key: name, input: child, resolved: resolveOne(child, root) });
    } else if (child && typeof child === "object") {
      collect(child, name, depth + 1, root, found);
    }
  }
}

function resolveOne(input: string, root: string): string {
  const absolute = resolve(root, input);
  try {
    if (existsSync(absolute)) return realpathSync(absolute);
    const parent = dirname(absolute);
    if (existsSync(parent)) {
      const realParent = realpathSync(parent);
      return join(realParent, basename(absolute));
    }
  } catch {
    return absolute.split(sep).join("/");
  }
  return absolute;
}

export function sameTargets(approved: readonly ResolvedTarget[], now: readonly ResolvedTarget[]): boolean {
  if (approved.length !== now.length) return false;
  for (let i = 0; i < approved.length; i += 1) {
    if (approved[i]?.resolved !== now[i]?.resolved || approved[i]?.key !== now[i]?.key || approved[i]?.input !== now[i]?.input) {
      return false;
    }
  }
  return true;
}
