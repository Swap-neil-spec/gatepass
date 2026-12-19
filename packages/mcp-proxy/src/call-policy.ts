import { readFileSync } from "node:fs";
import { canonical, digest } from "@gatepass/kit";
import { parseJsonStrict } from "@gatepass/receipt";
import { parseMajor } from "./amount.js";
import { toolNameOk } from "./policy.js";

const DEFAULT_POLICY: unknown = {
  id: "gp-proxy-v1",
  version: "2026-11-17",
  thresholds: {
    currency: { USD: "0.00", EUR: "0.00", GBP: "0.00" },
    tools: {},
  },
  budgets: [
    {
      id: "small_moves",
      tools: ["issue_refund", "refund_order", "transfer_funds", "send_wire", "create_transfer", "send_payment", "stripe_api_write"],
      currency: "USD",
      windowSeconds: 86400,
      maxCount: 25,
      maxSum: "500.00",
    },
  ],
  multi: [
    { currency: "USD", atOrAbove: "10000.00", required: 2, pool: 2 },
    { currency: "EUR", atOrAbove: "10000.00", required: 2, pool: 2 },
    { currency: "GBP", atOrAbove: "10000.00", required: 2, pool: 2 },
  ],
  destructiveHold: true,
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9_-]{3,64}$/;
const CURRENCY = /^[A-Z]{3}$/;
const ROOT_KEYS = new Set(["id", "version", "thresholds", "budgets", "multi", "destructiveHold"]);

export interface BudgetRule {
  id: string;
  tools: string[];
  currency: string;
  windowSeconds: number;
  maxCount: number;
  maxSum: string;
  maxMinor: bigint;
}

export interface MultiRule {
  currency: string;
  atOrAbove: string;
  atMinor: bigint;
  required: number;
  pool: number;
}

export interface CallPolicy {
  id: string;
  version: string;
  thresholds: {
    currency: Record<string, bigint>;
    tools: Record<string, Record<string, bigint>>;
  };
  budgets: BudgetRule[];
  multi: MultiRule[];
  destructiveHold: boolean;
  digest: string;
}

export type PolicyLoad =
  | { ok: true; policy: CallPolicy }
  | { ok: false; errors: string[] };

export function defaultCallPolicy(): CallPolicy {
  const loaded = parseCallPolicy(DEFAULT_POLICY);
  if (!loaded.ok) throw new Error(`default_policy:${loaded.errors.join(",")}`);
  return loaded.policy;
}

export function defaultPolicyDocument(): unknown {
  return DEFAULT_POLICY;
}

export function loadCallPolicy(text: string): PolicyLoad {
  let parsed: unknown;
  try {
    parsed = parseJsonStrict(text) as unknown;
  } catch {
    return { ok: false, errors: ["The policy file is not JSON."] };
  }
  return parseCallPolicy(parsed);
}

export function readCallPolicyFile(file: string): PolicyLoad {
  try {
    return loadCallPolicy(readFileSync(file, "utf8"));
  } catch {
    return { ok: false, errors: [`The policy file ${file} could not be read.`] };
  }
}

export function thresholdMinor(policy: CallPolicy, tool: string, currency: string): bigint | null {
  const toolRule = policy.thresholds.tools[tool];
  if (toolRule && Object.hasOwn(toolRule, currency)) return toolRule[currency] ?? null;
  if (Object.hasOwn(policy.thresholds.currency, currency)) return policy.thresholds.currency[currency] ?? null;
  return null;
}

export function multiFor(policy: CallPolicy, currency: string, minor: bigint): MultiRule | null {
  const rules = policy.multi.filter((rule) => rule.currency === currency && minor >= rule.atMinor);
  if (rules.length === 0) return null;
  return rules.reduce((best, rule) => (rule.required > best.required ? rule : best));
}

export function budgetFor(policy: CallPolicy, tool: string, currency: string, minor: bigint): BudgetRule | null {
  return (
    policy.budgets.find((rule) => rule.currency === currency && rule.tools.includes(tool) && minor <= rule.maxMinor) ??
    null
  );
}

export function parseCallPolicy(input: unknown): PolicyLoad {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["The policy must be a JSON object."] };
  }
  const root = input as Record<string, unknown>;
  for (const key of Object.keys(root)) {
    if (!ROOT_KEYS.has(key)) errors.push(`Unknown policy field ${key}.`);
  }
  if (typeof root.id !== "string" || !ID.test(root.id)) errors.push("Policy id must be 3 to 64 lowercase letters, digits, underscores, or hyphens.");
  if (typeof root.version !== "string" || !DATE.test(root.version)) errors.push("Policy version must be a date, YYYY-MM-DD.");
  if (typeof root.destructiveHold !== "boolean") errors.push("destructiveHold must be true or false.");
  const thresholds = parseThresholds(root.thresholds, errors);
  const budgets = parseBudgets(root.budgets, errors);
  const multi = parseMulti(root.multi, errors);
  if (errors.length > 0 || !thresholds || !budgets || !multi || typeof root.id !== "string" || typeof root.version !== "string") {
    return { ok: false, errors: errors.length > 0 ? errors : ["The policy could not be checked."] };
  }
  const policy: CallPolicy = {
    id: root.id,
    version: root.version,
    thresholds,
    budgets,
    multi,
    destructiveHold: root.destructiveHold === true,
    digest: "",
  };
  policy.digest = digest(canonical(serializable(policy)));
  return { ok: true, policy };
}

function parseThresholds(input: unknown, errors: string[]): CallPolicy["thresholds"] | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    errors.push("thresholds must be an object with currency and tools.");
    return null;
  }
  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "currency" && key !== "tools") errors.push(`Unknown thresholds field ${key}.`);
  }
  const currency = parseAmountMap(record.currency, "thresholds.currency", errors);
  const tools: Record<string, Record<string, bigint>> = {};
  if (!record.tools || typeof record.tools !== "object" || Array.isArray(record.tools)) {
    errors.push("thresholds.tools must be an object.");
    return null;
  }
  for (const [tool, value] of Object.entries(record.tools as Record<string, unknown>)) {
    if (!toolNameOk(tool)) errors.push(`Tool ${tool} cannot be used in a threshold.`);
    const amounts = parseAmountMap(value, `thresholds.tools.${tool}`, errors);
    if (amounts) tools[tool] = amounts;
  }
  if (!currency) return null;
  return { currency, tools };
}

function parseAmountMap(input: unknown, label: string, errors: string[]): Record<string, bigint> | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    errors.push(`${label} must be an object of currency amounts.`);
    return null;
  }
  const out: Record<string, bigint> = {};
  for (const [currency, value] of Object.entries(input as Record<string, unknown>)) {
    if (!CURRENCY.test(currency)) errors.push(`${label} currency ${currency} must be three uppercase letters.`);
    if (typeof value !== "string") {
      errors.push(`${label} amount for ${currency} must be a decimal string.`);
      continue;
    }
    const minor = parseMajor(value);
    if (minor === null) errors.push(`${label} amount for ${currency} must look like 12.50.`);
    else out[currency] = minor;
  }
  return out;
}

function parseBudgets(input: unknown, errors: string[]): BudgetRule[] | null {
  if (!Array.isArray(input)) {
    errors.push("budgets must be a list.");
    return null;
  }
  const rules: BudgetRule[] = [];
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push("Each budget must be an object.");
      continue;
    }
    const rule = item as Record<string, unknown>;
    for (const key of Object.keys(rule)) {
      if (!["id", "tools", "currency", "windowSeconds", "maxCount", "maxSum"].includes(key)) {
        errors.push(`Unknown budget field ${key}.`);
      }
    }
    if (typeof rule.id !== "string" || !/^[a-z0-9_]{2,64}$/.test(rule.id)) errors.push("Each budget needs an id of letters, digits, and underscores.");
    if (typeof rule.id === "string" && seen.has(rule.id)) errors.push(`Budget ${rule.id} is listed twice.`);
    if (typeof rule.id === "string") seen.add(rule.id);
    if (!Array.isArray(rule.tools) || rule.tools.length === 0 || rule.tools.some((tool) => typeof tool !== "string" || !toolNameOk(tool))) {
      errors.push("Each budget needs a list of tool names.");
    }
    if (typeof rule.currency !== "string" || !CURRENCY.test(rule.currency)) errors.push("Each budget needs a currency.");
    if (!integerIn(rule.windowSeconds, 60, 60 * 60 * 24 * 30)) errors.push("Budget windowSeconds must be an integer from 60 to 2592000.");
    if (!integerIn(rule.maxCount, 1, 10_000)) errors.push("Budget maxCount must be an integer from 1 to 10000.");
    const maxMinor = typeof rule.maxSum === "string" ? parseMajor(rule.maxSum) : null;
    if (maxMinor === null || maxMinor <= 0n) errors.push("Budget maxSum must be a decimal amount above 0.00.");
    if (
      typeof rule.id === "string" &&
      Array.isArray(rule.tools) &&
      typeof rule.currency === "string" &&
      typeof rule.windowSeconds === "number" &&
      typeof rule.maxCount === "number" &&
      typeof rule.maxSum === "string" &&
      maxMinor !== null
    ) {
      rules.push({
        id: rule.id,
        tools: rule.tools.filter((tool): tool is string => typeof tool === "string"),
        currency: rule.currency,
        windowSeconds: rule.windowSeconds,
        maxCount: rule.maxCount,
        maxSum: rule.maxSum,
        maxMinor,
      });
    }
  }
  return rules;
}

function parseMulti(input: unknown, errors: string[]): MultiRule[] | null {
  if (!Array.isArray(input)) {
    errors.push("multi must be a list.");
    return null;
  }
  const rules: MultiRule[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push("Each multi rule must be an object.");
      continue;
    }
    const rule = item as Record<string, unknown>;
    for (const key of Object.keys(rule)) {
      if (!["currency", "atOrAbove", "required", "pool"].includes(key)) errors.push(`Unknown multi field ${key}.`);
    }
    if (typeof rule.currency !== "string" || !CURRENCY.test(rule.currency)) errors.push("Each multi rule needs a currency.");
    const atMinor = typeof rule.atOrAbove === "string" ? parseMajor(rule.atOrAbove) : null;
    if (atMinor === null || atMinor <= 0n) errors.push("multi atOrAbove must be a decimal amount above 0.00.");
    if (!integerIn(rule.required, 2, 5)) errors.push("multi required must be an integer from 2 to 5.");
    if (!integerIn(rule.pool, 2, 10)) errors.push("multi pool must be an integer from 2 to 10.");
    if (typeof rule.required === "number" && typeof rule.pool === "number" && rule.pool < rule.required) {
      errors.push("multi pool must be at least the required count.");
    }
    if (typeof rule.currency === "string" && typeof rule.atOrAbove === "string" && typeof rule.required === "number" && typeof rule.pool === "number" && atMinor !== null) {
      rules.push({ currency: rule.currency, atOrAbove: rule.atOrAbove, atMinor, required: rule.required, pool: rule.pool });
    }
  }
  return rules;
}

function integerIn(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function serializable(policy: CallPolicy): unknown {
  return {
    id: policy.id,
    version: policy.version,
    destructiveHold: policy.destructiveHold,
    thresholds: {
      currency: mapAmounts(policy.thresholds.currency),
      tools: Object.fromEntries(Object.entries(policy.thresholds.tools).map(([tool, amounts]) => [tool, mapAmounts(amounts)])),
    },
    budgets: policy.budgets.map((rule) => ({
      id: rule.id,
      tools: rule.tools,
      currency: rule.currency,
      windowSeconds: rule.windowSeconds,
      maxCount: rule.maxCount,
      maxSum: rule.maxSum,
    })),
    multi: policy.multi.map((rule) => ({
      currency: rule.currency,
      atOrAbove: rule.atOrAbove,
      required: rule.required,
      pool: rule.pool,
    })),
  };
}

function mapAmounts(amounts: Record<string, bigint>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [currency, minor] of Object.entries(amounts)) out[currency] = formatStored(minor);
  return out;
}

function formatStored(minor: bigint): string {
  const whole = minor / 100n;
  const frac = (minor % 100n).toString().padStart(2, "0");
  return `${whole.toString()}.${frac}`;
}
