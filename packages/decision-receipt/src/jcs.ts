import { createHash } from "node:crypto";

const MAX_SAFE = 9007199254740991n;
const INT_LIT = /^-?(0|[1-9][0-9]*)$/;

export class JsonNum {
  constructor(readonly lit: string) {}
}

export type Json = null | boolean | string | JsonNum | Json[] | { [key: string]: Json };

export class JsonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JsonError";
  }
}

export function jcs(value: Json, intBound = false): string {
  return write(value, intBound);
}

export function jcsPlain(value: unknown): string {
  return writePlain(value);
}

function writePlain(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return canonString(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new JsonError("non_finite");
    if (Object.is(value, -0) || value === 0) return "0";
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((item) => writePlain(item)).join(",")}]`;
  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const keys = Object.keys(source).sort(utf16Less);
    return `{${keys.map((key) => `${canonString(key)}:${writePlain(source[key])}`).join(",")}}`;
  }
  throw new JsonError("unsupported");
}

export function sha256(bytes: Uint8Array | string): string {
  const h = createHash("sha256");
  h.update(typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes);
  return h.digest("hex");
}

function write(value: Json, intBound: boolean): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return canonString(value);
  if (value instanceof JsonNum) return writeNumber(value, intBound);
  if (Array.isArray(value)) return `[${value.map((item) => write(item, intBound)).join(",")}]`;
  const keys = Object.keys(value).sort(utf16Less);
  return `{${keys.map((key) => `${canonString(key)}:${write(value[key] as Json, intBound)}`).join(",")}}`;
}

function writeNumber(num: JsonNum, intBound: boolean): string {
  if (intBound && INT_LIT.test(num.lit)) {
    const n = BigInt(num.lit);
    if (n > MAX_SAFE || n < -MAX_SAFE) throw new JsonError(`number ${num.lit} is outside the safe integer range`);
  }
  const f = Number(num.lit);
  if (!Number.isFinite(f)) throw new JsonError(`number ${num.lit} is not a finite IEEE 754 double`);
  if (Object.is(f, -0) || f === 0) return "0";
  return JSON.stringify(f);
}

function canonString(value: string): string {
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (code < 0x20 || code === 0x2028 || code === 0x2029) out += `\\u${code.toString(16).padStart(4, "0")}`;
    else out += ch;
  }
  return `${out}"`;
}

function utf16Less(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function parseJson(bytes: Uint8Array, depthLimit = 64): Json {
  if (!utf8Ok(bytes)) throw new JsonError("not valid UTF-8");
  const text = Buffer.from(bytes).toString("utf8");
  const p = new Parser(text, depthLimit);
  const value = p.parseValue(0);
  p.skip();
  if (p.i !== text.length) throw new JsonError("trailing data");
  return value;
}

function utf8Ok(bytes: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

class Parser {
  i = 0;
  constructor(
    readonly text: string,
    readonly depthLimit: number,
  ) {}

  parseValue(depth: number): Json {
    if (depth > this.depthLimit) throw new JsonError("nesting deeper than 64");
    this.skip();
    const c = this.text[this.i];
    if (c === "{") return this.object(depth);
    if (c === "[") return this.array(depth);
    if (c === '"') return this.string();
    if (c === "t") return this.literal("true", true);
    if (c === "f") return this.literal("false", false);
    if (c === "n") return this.literal("null", null);
    if (c === "-" || (c !== undefined && c >= "0" && c <= "9")) return this.number();
    throw new JsonError("not JSON");
  }

  object(depth: number): { [key: string]: Json } {
    this.i += 1;
    const out: { [key: string]: Json } = {};
    this.skip();
    if (this.text[this.i] === "}") {
      this.i += 1;
      return out;
    }
    while (this.i < this.text.length) {
      this.skip();
      if (this.text[this.i] !== '"') throw new JsonError("object key");
      const key = this.string();
      if (Object.hasOwn(out, key)) throw new JsonError("duplicate member");
      this.skip();
      if (this.text[this.i] !== ":") throw new JsonError("object colon");
      this.i += 1;
      out[key] = this.parseValue(depth + 1);
      this.skip();
      if (this.text[this.i] === "}") {
        this.i += 1;
        return out;
      }
      if (this.text[this.i] !== ",") throw new JsonError("object comma");
      this.i += 1;
    }
    throw new JsonError("object end");
  }

  array(depth: number): Json[] {
    this.i += 1;
    const out: Json[] = [];
    this.skip();
    if (this.text[this.i] === "]") {
      this.i += 1;
      return out;
    }
    while (this.i < this.text.length) {
      out.push(this.parseValue(depth + 1));
      this.skip();
      if (this.text[this.i] === "]") {
        this.i += 1;
        return out;
      }
      if (this.text[this.i] !== ",") throw new JsonError("array comma");
      this.i += 1;
    }
    throw new JsonError("array end");
  }

  string(): string {
    this.i += 1;
    let out = "";
    while (this.i < this.text.length) {
      const c = this.text[this.i] ?? "";
      if (c === '"') {
        this.i += 1;
        return out;
      }
      if (c === "\\") {
        const e = this.text[this.i + 1];
        if (e === '"' || e === "\\" || e === "/") {
          out += e;
          this.i += 2;
          continue;
        }
        if (e === "b") {
          out += "\b";
          this.i += 2;
          continue;
        }
        if (e === "f") {
          out += "\f";
          this.i += 2;
          continue;
        }
        if (e === "n") {
          out += "\n";
          this.i += 2;
          continue;
        }
        if (e === "r") {
          out += "\r";
          this.i += 2;
          continue;
        }
        if (e === "t") {
          out += "\t";
          this.i += 2;
          continue;
        }
        if (e === "u") {
          const pair = this.uEscape();
          out += pair;
          continue;
        }
        throw new JsonError("bad escape");
      }
      const code = c.codePointAt(0) ?? 0;
      if (code < 0x20) throw new JsonError("control character");
      out += c;
      this.i += c.length;
    }
    throw new JsonError("string end");
  }

  uEscape(): string {
    const unit = this.hex4();
    if (unit >= 0xd800 && unit <= 0xdbff) {
      if (this.text[this.i] !== "\\" || this.text[this.i + 1] !== "u") throw new JsonError("unpaired surrogate");
      this.i += 2;
      const low = this.hex4();
      if (low < 0xdc00 || low > 0xdfff) throw new JsonError("unpaired surrogate");
      return String.fromCharCode(unit, low);
    }
    if (unit >= 0xdc00 && unit <= 0xdfff) throw new JsonError("unpaired surrogate");
    return String.fromCharCode(unit);
  }

  hex4(): number {
    const hex = this.text.slice(this.i, this.i + 4);
    if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new JsonError("bad \\u escape");
    this.i += 4;
    return Number.parseInt(hex, 16);
  }

  number(): JsonNum {
    const start = this.i;
    if (this.text[this.i] === "-") this.i += 1;
    if (this.text[this.i] === "0") this.i += 1;
    else if (this.text[this.i] !== undefined && this.text[this.i]! >= "1" && this.text[this.i]! <= "9") {
      while (this.digit()) this.i += 1;
    } else throw new JsonError("number");
    if (this.text[this.i] === ".") {
      this.i += 1;
      if (!this.digit()) throw new JsonError("number");
      while (this.digit()) this.i += 1;
    }
    if (this.text[this.i] === "e" || this.text[this.i] === "E") {
      this.i += 1;
      if (this.text[this.i] === "+" || this.text[this.i] === "-") this.i += 1;
      if (!this.digit()) throw new JsonError("number");
      while (this.digit()) this.i += 1;
    }
    return new JsonNum(this.text.slice(start, this.i));
  }

  literal(word: string, value: boolean | null): boolean | null {
    if (this.text.slice(this.i, this.i + word.length) !== word) throw new JsonError("literal");
    this.i += word.length;
    return value;
  }

  digit(): boolean {
    const c = this.text[this.i];
    return c !== undefined && c >= "0" && c <= "9";
  }

  skip(): void {
    while (this.i < this.text.length && " \n\r\t".includes(this.text[this.i] ?? "")) this.i += 1;
  }
}

export function isObject(value: unknown): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof JsonNum);
}

export function asString(value: Json | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function plain(value: Json): unknown {
  if (value instanceof JsonNum) {
    const n = Number(value.lit);
    if (!Number.isFinite(n)) throw new JsonError("number");
    return n;
  }
  if (Array.isArray(value)) return value.map((item) => plain(item));
  if (isObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) out[key] = plain(value[key] as Json);
    return out;
  }
  return value;
}
