/**
 * Strict JSON parse. Duplicate object keys are refused before any value is returned.
 * JSON.parse keeps the last duplicate silently, which would let displayed and
 * executed arguments diverge.
 */

export class JsonStrictError extends Error {
  readonly code: "duplicate_key" | "json";

  constructor(code: "duplicate_key" | "json", message: string) {
    super(message);
    this.name = "JsonStrictError";
    this.code = code;
  }
}

export function parseJsonStrict(text: string): unknown {
  if (typeof text !== "string") throw new JsonStrictError("json", "json");
  scanNoDuplicateKeys(text);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new JsonStrictError("json", "json");
  }
}

export function assertNoDuplicateKeys(text: string): void {
  scanNoDuplicateKeys(text);
}

function scanNoDuplicateKeys(text: string): void {
  const scanner = new Scanner(text);
  scanner.parseValue();
  scanner.skipWs();
  if (!scanner.eof()) throw new JsonStrictError("json", "json");
}

class Scanner {
  private i = 0;

  constructor(private readonly text: string) {}

  eof(): boolean {
    return this.i >= this.text.length;
  }

  skipWs(): void {
    while (this.i < this.text.length) {
      const c = this.text.charCodeAt(this.i);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) this.i += 1;
      else break;
    }
  }

  parseValue(): void {
    this.skipWs();
    if (this.eof()) throw new JsonStrictError("json", "json");
    const c = this.text[this.i];
    if (c === "{") this.parseObject();
    else if (c === "[") this.parseArray();
    else if (c === '"') this.parseString();
    else if (c === "-" || (c !== undefined && c >= "0" && c <= "9")) this.parseNumber();
    else if (this.text.startsWith("true", this.i)) this.i += 4;
    else if (this.text.startsWith("false", this.i)) this.i += 5;
    else if (this.text.startsWith("null", this.i)) this.i += 4;
    else throw new JsonStrictError("json", "json");
  }

  private parseObject(): void {
    this.i += 1;
    this.skipWs();
    const keys = new Set<string>();
    if (this.text[this.i] === "}") {
      this.i += 1;
      return;
    }
    while (true) {
      this.skipWs();
      if (this.text[this.i] !== '"') throw new JsonStrictError("json", "json");
      const key = this.parseString();
      if (keys.has(key)) throw new JsonStrictError("duplicate_key", "duplicate_key");
      keys.add(key);
      this.skipWs();
      if (this.text[this.i] !== ":") throw new JsonStrictError("json", "json");
      this.i += 1;
      this.parseValue();
      this.skipWs();
      const next = this.text[this.i];
      if (next === ",") {
        this.i += 1;
        continue;
      }
      if (next === "}") {
        this.i += 1;
        return;
      }
      throw new JsonStrictError("json", "json");
    }
  }

  private parseArray(): void {
    this.i += 1;
    this.skipWs();
    if (this.text[this.i] === "]") {
      this.i += 1;
      return;
    }
    while (true) {
      this.parseValue();
      this.skipWs();
      const next = this.text[this.i];
      if (next === ",") {
        this.i += 1;
        continue;
      }
      if (next === "]") {
        this.i += 1;
        return;
      }
      throw new JsonStrictError("json", "json");
    }
  }

  private parseString(): string {
    this.i += 1;
    let out = "";
    while (this.i < this.text.length) {
      const c = this.text[this.i];
      if (c === '"') {
        this.i += 1;
        return out;
      }
      if (c === "\\") {
        this.i += 1;
        if (this.eof()) throw new JsonStrictError("json", "json");
        const esc = this.text[this.i];
        this.i += 1;
        if (esc === '"' || esc === "\\" || esc === "/") out += esc;
        else if (esc === "b") out += "\b";
        else if (esc === "f") out += "\f";
        else if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else if (esc === "u") {
          const hex = this.text.slice(this.i, this.i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new JsonStrictError("json", "json");
          out += String.fromCharCode(Number.parseInt(hex, 16));
          this.i += 4;
        } else throw new JsonStrictError("json", "json");
        continue;
      }
      if (c === undefined || c.charCodeAt(0) < 0x20) throw new JsonStrictError("json", "json");
      out += c;
      this.i += 1;
    }
    throw new JsonStrictError("json", "json");
  }

  private parseNumber(): void {
    const start = this.i;
    if (this.text[this.i] === "-") this.i += 1;
    if (this.text[this.i] === "0") this.i += 1;
    else if (this.text[this.i] !== undefined && this.text[this.i]! >= "1" && this.text[this.i]! <= "9") {
      this.i += 1;
      while (this.text[this.i] !== undefined && this.text[this.i]! >= "0" && this.text[this.i]! <= "9") this.i += 1;
    } else throw new JsonStrictError("json", "json");
    if (this.text[this.i] === ".") {
      this.i += 1;
      if (this.text[this.i] === undefined || this.text[this.i]! < "0" || this.text[this.i]! > "9") {
        throw new JsonStrictError("json", "json");
      }
      while (this.text[this.i] !== undefined && this.text[this.i]! >= "0" && this.text[this.i]! <= "9") this.i += 1;
    }
    if (this.text[this.i] === "e" || this.text[this.i] === "E") {
      this.i += 1;
      if (this.text[this.i] === "+" || this.text[this.i] === "-") this.i += 1;
      if (this.text[this.i] === undefined || this.text[this.i]! < "0" || this.text[this.i]! > "9") {
        throw new JsonStrictError("json", "json");
      }
      while (this.text[this.i] !== undefined && this.text[this.i]! >= "0" && this.text[this.i]! <= "9") this.i += 1;
    }
    if (this.i === start) throw new JsonStrictError("json", "json");
  }
}

export async function readStrictJsonRequest(request: Request): Promise<{ request: Request; error: Response | null }> {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return { request, error: null };
  const text = await request.text();
  if (text.length > 0) {
    const trimmed = text.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        parseJsonStrict(text);
      } catch (error) {
        const duplicate = error instanceof JsonStrictError && error.code === "duplicate_key";
        return {
          request,
          error: Response.json({ error: duplicate ? "duplicate_key" : "json", status: "blocked" }, { status: 400 }),
        };
      }
    }
  }
  const headers = new Headers(request.headers);
  return {
    request: new Request(request.url, { method: request.method, headers, body: text.length > 0 ? text : undefined }),
    error: null,
  };
}
