import { moneyFieldNames } from "./money.js";
import { normalizeKey } from "./amount.js";

const READ_METHODS = new Set(["get", "head"]);
const WRITE_METHODS = new Set(["post", "put", "patch"]);
const DELETE_METHODS = new Set(["delete"]);
const METHOD_KEYS = new Set(["method", "httpmethod", "verb"]);
const PATH_KEYS = new Set(["path", "url", "endpoint", "resource", "uri"]);
const VERB_KEYS = new Set(["action", "operation", "command", "op"]);
const SQL_KEYS = new Set(["sql", "statement", "query"]);
const BANK_KEYS = new Set(["bankaccount", "accountnumber", "routingnumber"]);
const DESTRUCTIVE_VERBS = new Set(["delete", "drop", "destroy", "truncate", "wipe", "purge", "rotate", "revoke"]);
const MONEY_RESOURCE =
  /(?:^|[/_.\-\s])(?:refunds?|payouts?|transfers?|charges?|payment[-_\s]?intents?|bank[-_\s]?accounts?|external[-_\s]?accounts?)(?:$|[/_.\-\s])/i;

export type CallKind = "read" | "money" | "destructive" | "standing" | "unclassified";

export interface ToolFacts {
  seen: boolean;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  moneyFields: string[];
  genericSchema: boolean;
}

export interface ClassifiedCall {
  kind: CallKind;
  genericWrite: boolean;
}

export function factsFromTool(tool: { name: string; inputSchema?: unknown; annotations?: unknown }): ToolFacts {
  const annotations = tool.annotations;
  const record = annotations && typeof annotations === "object" && !Array.isArray(annotations)
    ? (annotations as Record<string, unknown>)
    : {};
  return {
    seen: true,
    readOnlyHint: record.readOnlyHint === true,
    destructiveHint: record.destructiveHint === true,
    moneyFields: moneyFieldNames(tool.inputSchema),
    genericSchema: schemaIsGeneric(tool.inputSchema) || genericToolName(tool.name),
  };
}

export function classifyCall(input: {
  tool: string;
  args: Record<string, unknown>;
  facts: ToolFacts | null;
  riskyNames: ReadonlySet<string>;
}): ClassifiedCall {
  const facts = input.facts;
  const genericWrite = genericToolName(input.tool) || facts?.genericSchema === true;
  const signals = readSignals(input.args);
  const clearRead = isClearRead(input.tool, facts, signals, genericWrite);
  if (clearRead && !moneyWrite(signals)) {
    return { kind: "read", genericWrite };
  }
  if (moneyWrite(signals) || moneyTool(input.tool, facts, input.riskyNames, signals)) {
    return { kind: "money", genericWrite };
  }
  if (isDestructive(input.tool, facts, signals)) {
    return { kind: "destructive", genericWrite };
  }
  if (genericWrite) return { kind: "unclassified", genericWrite: true };
  if (!facts?.seen) return { kind: "unclassified", genericWrite: false };
  return { kind: "standing", genericWrite: false };
}

export function shouldHold(input: {
  kind: CallKind;
  quiet: boolean;
  defaultDeny: boolean;
  destructiveHold: boolean;
}): boolean {
  if (input.quiet) return false;
  if (input.kind === "read") return false;
  if (input.kind === "money") return true;
  if (input.kind === "destructive") return input.destructiveHold;
  if (input.kind === "unclassified") return true;
  return input.defaultDeny;
}

export function genericToolName(name: string): boolean {
  return /(?:^|_)(api_write|http_request|http_call|raw_request|call_api|api_request|api_call)$/.test(name);
}

function moneyTool(tool: string, facts: ToolFacts | null, riskyNames: ReadonlySet<string>, signals: Signals): boolean {
  if (signals.method === "read") return false;
  if (riskyNames.has(tool)) return true;
  if (facts && facts.moneyFields.length > 0 && !facts.readOnlyHint) return true;
  return false;
}

function moneyWrite(signals: Signals): boolean {
  if (signals.method === "read" || signals.conflict) return false;
  if (signals.moneyResource && signals.method === "write") return true;
  if (signals.moneyResource && signals.method === "unknown" && signals.hasAmount) return true;
  if (signals.bankChange && signals.method === "write") return true;
  if (signals.hasAmount && signals.method === "write") return true;
  if (signals.hasAmount && signals.hasCurrency) return true;
  return false;
}

function isClearRead(tool: string, facts: ToolFacts | null, signals: Signals, genericWrite: boolean): boolean {
  if (signals.conflict) return false;
  if (signals.method === "read") return true;
  if (signals.method === "write" || signals.method === "delete") return false;
  if (facts?.readOnlyHint) return true;
  if (!genericWrite && readToolName(tool) && !signals.destructive && !signals.moneyResource && !signals.bankChange) return true;
  return false;
}

function isDestructive(tool: string, facts: ToolFacts | null, signals: Signals): boolean {
  if (signals.method === "read") return false;
  if (facts?.destructiveHint) return true;
  if (destructiveToolName(tool)) return true;
  if (signals.destructive || signals.method === "delete") return true;
  return false;
}

function readToolName(name: string): boolean {
  return /^(get|list|retrieve|read|lookup|search|fetch|describe|show)_[a-z0-9_]+$/.test(name);
}

function destructiveToolName(name: string): boolean {
  return /^(delete|drop|destroy|wipe|truncate|purge|rotate|revoke)_[a-z0-9_]+$/.test(name);
}

function schemaIsGeneric(schema: unknown): boolean {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return false;
  const properties = (schema as { properties?: unknown }).properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) return false;
  const names = Object.keys(properties as Record<string, unknown>).map((key) => normalizeKey(key));
  const method = names.some((name) => METHOD_KEYS.has(name));
  const path = names.some((name) => PATH_KEYS.has(name));
  return method && path;
}

interface Signals {
  method: "read" | "write" | "delete" | "unknown";
  conflict: boolean;
  moneyResource: boolean;
  bankChange: boolean;
  hasAmount: boolean;
  hasCurrency: boolean;
  destructive: boolean;
}

function readSignals(args: Record<string, unknown>): Signals {
  const methods = new Set<"read" | "write" | "delete">();
  const signals: Signals = {
    method: "unknown",
    conflict: false,
    moneyResource: false,
    bankChange: false,
    hasAmount: false,
    hasCurrency: false,
    destructive: false,
  };
  walk(args, 0, methods, signals);
  if (methods.size > 1) {
    signals.conflict = true;
    signals.method = "unknown";
  } else if (methods.has("delete")) signals.method = "delete";
  else if (methods.has("write")) signals.method = "write";
  else if (methods.has("read")) signals.method = "read";
  return signals;
}

function walk(value: unknown, depth: number, methods: Set<"read" | "write" | "delete">, signals: Signals): void {
  if (depth > 8 || !value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, depth + 1, methods, signals);
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const name = normalizeKey(key);
    if (METHOD_KEYS.has(name) && typeof child === "string") noteMethod(child, methods);
    if (PATH_KEYS.has(name) && typeof child === "string") notePath(child, signals);
    if (VERB_KEYS.has(name) && typeof child === "string" && DESTRUCTIVE_VERBS.has(child.trim().toLowerCase())) {
      signals.destructive = true;
    }
    if (SQL_KEYS.has(name) && typeof child === "string" && /^\s*(drop|truncate|delete\s+from)\b/i.test(child)) {
      signals.destructive = true;
    }
    if (BANK_KEYS.has(name)) signals.bankChange = true;
    if (name === "amount" || name === "amountcents" || name === "unitamount") signals.hasAmount = true;
    if (name === "currency" || name === "currencycode") signals.hasCurrency = true;
    if (child && typeof child === "object") walk(child, depth + 1, methods, signals);
  }
}

function noteMethod(value: string, methods: Set<"read" | "write" | "delete">): void {
  const method = value.trim().toLowerCase();
  if (READ_METHODS.has(method)) methods.add("read");
  else if (WRITE_METHODS.has(method)) methods.add("write");
  else if (DELETE_METHODS.has(method)) methods.add("delete");
}

function notePath(value: string, signals: Signals): void {
  const path = pathOf(value);
  if (MONEY_RESOURCE.test(path)) signals.moneyResource = true;
  if (/(?:^|[/_.\-\s])(?:bank[-_\s]?accounts?|external[-_\s]?accounts?)(?:$|[/_.\-\s])/i.test(path)) {
    signals.bankChange = true;
  }
}

function pathOf(value: string): string {
  try {
    if (value.includes("://")) return new URL(value).pathname;
  } catch {
    return value;
  }
  return value;
}
