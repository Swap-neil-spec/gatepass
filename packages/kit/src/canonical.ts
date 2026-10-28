const BAD_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function canonical(value: unknown): string {
  return JSON.stringify(normalize(value, 0));
}

function normalize(value: unknown, depth: number): unknown {
  if (depth > 8) throw new Error("too_deep");
  if (value === null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("non_finite");
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => normalize(item, depth + 1));
  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (BAD_KEYS.has(key)) throw new Error("bad_key");
      const child = source[key];
      if (child === undefined) continue;
      out[key] = normalize(child, depth + 1);
    }
    return out;
  }
  throw new Error("unsupported_type");
}

export function actionDigestInput(action: {
  firmId: string;
  agentId: string;
  permitId: string;
  tool: string;
  args: Record<string, unknown>;
}): unknown {
  return {
    v: 1,
    firmId: action.firmId,
    agentId: action.agentId,
    permitId: action.permitId,
    tool: action.tool,
    args: action.args,
  };
}
