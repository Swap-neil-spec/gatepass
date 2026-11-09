export const WAITLIST_STORE_NAME = "gatepass-waitlist";

export function parseWaitlistExport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "Export must be a JSON array of {store, key, value}." };
  }
  if (!Array.isArray(data)) {
    return { ok: false, error: "Export must be a JSON array of {store, key, value}." };
  }
  const entries = [];
  let invalid = 0;
  for (const item of data) {
    const normalized = normalizeEntry(item);
    if (!normalized) {
      invalid += 1;
      continue;
    }
    entries.push(normalized);
  }
  return { ok: true, entries, invalid };
}

function normalizeEntry(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  if (typeof item.store !== "string" || item.store.trim() === "") return null;
  if (typeof item.key !== "string" || item.key.trim() === "" || item.key.includes("\n") || item.key.includes("\r")) {
    return null;
  }
  const value = normalizeValue(item.value);
  if (value === null) return null;
  return { store: item.store, key: item.key, value };
}

function normalizeValue(value) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && !Array.isArray(value)) return JSON.stringify(value);
  return null;
}

export function planWrites(entries, existingKeys, storeName = WAITLIST_STORE_NAME) {
  const existing = existingKeys instanceof Set ? existingKeys : new Set(existingKeys);
  const seen = new Set();
  const write = [];
  let skipped = 0;
  let otherStore = 0;
  for (const entry of entries) {
    if (entry.store !== storeName) {
      otherStore += 1;
      continue;
    }
    if (seen.has(entry.key) || existing.has(entry.key)) {
      skipped += 1;
      seen.add(entry.key);
      continue;
    }
    seen.add(entry.key);
    write.push({ key: entry.key, value: entry.value });
  }
  return { write, skipped, otherStore };
}

export function keysFromList(payload) {
  const list = Array.isArray(payload) ? payload : payload && Array.isArray(payload.result) ? payload.result : null;
  if (!list) return null;
  const keys = [];
  for (const item of list) {
    if (typeof item === "string") keys.push(item);
    else if (item && typeof item.name === "string") keys.push(item.name);
    else if (item && typeof item.key === "string") keys.push(item.key);
    else return null;
  }
  return keys;
}

export function namespaceIdFromToml(toml) {
  const blocks = toml.split("[[kv_namespaces]]").slice(1);
  for (const block of blocks) {
    const binding = /binding\s*=\s*"WAITLIST"/.exec(block);
    const id = /id\s*=\s*"([0-9a-fA-F]+)"/.exec(block);
    if (binding && id) return id[1];
  }
  return null;
}
