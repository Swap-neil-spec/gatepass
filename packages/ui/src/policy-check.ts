const ID = /^[a-z0-9_-]{3,64}$/;
const BUDGET_ID = /^[a-z0-9_]{2,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
const TOOL = /^[a-z0-9_]{2,64}$/;
const AMOUNT = /^(?:0|[1-9]\d*)\.\d{2}$/;
const ROOT = new Set(["id", "version", "thresholds", "budgets", "multi", "destructiveHold"]);

/** Checks a call policy the way the workflow gate reads one. Returns human errors. */
export function checkCallPolicy(input: unknown): string[] {
  const errors: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return ["The policy must be a JSON object."];
  const root = input as Record<string, unknown>;
  for (const key of Object.keys(root)) {
    if (!ROOT.has(key)) errors.push(`Unknown policy field ${key}.`);
  }
  if (typeof root.id !== "string" || !ID.test(root.id)) errors.push("Policy id must be 3 to 64 lowercase letters, digits, underscores, or hyphens.");
  if (typeof root.version !== "string" || !DATE.test(root.version)) errors.push("Policy version must be a date, YYYY-MM-DD.");
  if (typeof root.destructiveHold !== "boolean") errors.push("destructiveHold must be true or false.");
  checkThresholds(root.thresholds, errors);
  checkBudgets(root.budgets, errors);
  checkMulti(root.multi, errors);
  return errors;
}

function checkThresholds(input: unknown, errors: string[]): void {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    errors.push("thresholds must be an object with currency and tools.");
    return;
  }
  const record = input as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "currency" && key !== "tools") errors.push(`Unknown thresholds field ${key}.`);
  }
  checkAmountMap(record.currency, "thresholds.currency", errors);
  if (!record.tools || typeof record.tools !== "object" || Array.isArray(record.tools)) {
    errors.push("thresholds.tools must be an object.");
    return;
  }
  for (const [tool, value] of Object.entries(record.tools as Record<string, unknown>)) {
    if (!toolOk(tool)) errors.push(`Tool ${tool} cannot be used in a threshold.`);
    checkAmountMap(value, `thresholds.tools.${tool}`, errors);
  }
}

function checkAmountMap(input: unknown, label: string, errors: string[]): void {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    errors.push(`${label} must be an object of currency amounts.`);
    return;
  }
  for (const [currency, value] of Object.entries(input as Record<string, unknown>)) {
    if (!CURRENCY.test(currency)) errors.push(`${label} currency ${currency} must be three uppercase letters.`);
    if (typeof value !== "string" || !AMOUNT.test(value)) errors.push(`${label} amount for ${currency} must look like 12.50.`);
  }
}

function checkBudgets(input: unknown, errors: string[]): void {
  if (!Array.isArray(input)) {
    errors.push("budgets must be a list.");
    return;
  }
  const seen = new Set<string>();
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push("Each budget must be an object.");
      continue;
    }
    const rule = item as Record<string, unknown>;
    for (const key of Object.keys(rule)) {
      if (!["id", "tools", "currency", "windowSeconds", "maxCount", "maxSum"].includes(key)) errors.push(`Unknown budget field ${key}.`);
    }
    if (typeof rule.id !== "string" || !BUDGET_ID.test(rule.id)) errors.push("Each budget needs an id of letters, digits, and underscores.");
    if (typeof rule.id === "string") {
      if (seen.has(rule.id)) errors.push(`Budget ${rule.id} is listed twice.`);
      seen.add(rule.id);
    }
    if (!Array.isArray(rule.tools) || rule.tools.length === 0 || rule.tools.some((tool) => typeof tool !== "string" || !toolOk(tool))) {
      errors.push("Each budget needs a list of tool names.");
    }
    if (typeof rule.currency !== "string" || !CURRENCY.test(rule.currency)) errors.push("Each budget needs a currency.");
    if (!integerIn(rule.windowSeconds, 60, 60 * 60 * 24 * 30)) errors.push("Budget windowSeconds must be an integer from 60 to 2592000.");
    if (!integerIn(rule.maxCount, 1, 10000)) errors.push("Budget maxCount must be an integer from 1 to 10000.");
    if (typeof rule.maxSum !== "string" || !AMOUNT.test(rule.maxSum) || rule.maxSum === "0.00") {
      errors.push("Budget maxSum must be a decimal amount above 0.00.");
    }
  }
}

function checkMulti(input: unknown, errors: string[]): void {
  if (!Array.isArray(input)) {
    errors.push("multi must be a list.");
    return;
  }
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
    if (typeof rule.atOrAbove !== "string" || !AMOUNT.test(rule.atOrAbove) || rule.atOrAbove === "0.00") {
      errors.push("multi atOrAbove must be a decimal amount above 0.00.");
    }
    if (!integerIn(rule.required, 2, 5)) errors.push("multi required must be an integer from 2 to 5.");
    if (!integerIn(rule.pool, 2, 10)) errors.push("multi pool must be an integer from 2 to 10.");
    if (typeof rule.required === "number" && typeof rule.pool === "number" && rule.pool < rule.required) {
      errors.push("multi pool must be at least the required count.");
    }
  }
}

function toolOk(name: string): boolean {
  return TOOL.test(name) && name !== "revoke";
}

function integerIn(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
