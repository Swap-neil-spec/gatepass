import { MemoryStore } from "./memory.js";
import { PostgresStore } from "./postgres.js";
import { SqliteStore } from "./sqlite.js";
import type { StateStore } from "./types.js";

export function openStore(spec = process.env.GATEPASS_STORE ?? "memory"): StateStore {
  if (spec === "memory" || spec === "memory:") return new MemoryStore();
  if (spec.startsWith("sqlite:")) return new SqliteStore(spec.slice("sqlite:".length));
  if (spec.startsWith("postgres:") || spec.startsWith("postgresql:")) return new PostgresStore(spec);
  throw new Error("store_spec");
}
