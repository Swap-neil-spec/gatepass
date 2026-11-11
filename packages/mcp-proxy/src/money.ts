const MONEY_WORDS = new Set(["amount", "currency", "payee", "recipient", "iban", "account"]);

export interface MoneyTool {
  name: string;
  fields: string[];
}

export function moneyFieldNames(schema: unknown): string[] {
  const found: string[] = [];
  walk(schema, found, 0);
  return found;
}

export function classificationLine(found: readonly MoneyTool[], holdOthers: boolean): string {
  const list = found.map((item) => `${item.name} (${item.fields.join(", ")})`).join("; ");
  const rest = holdOthers
    ? "Other tools also wait for a person. A name in --quiet does not. --no-default-deny lets other tools run. Money tools still wait."
    : "Other tools are not held. Money tools still wait.";
  return `Money tools: ${list}. ${rest}`;
}

function walk(node: unknown, found: string[], depth: number): void {
  if (depth > 8 || !node || typeof node !== "object" || Array.isArray(node)) return;
  const record = node as Record<string, unknown>;
  const properties = record.properties;
  if (properties && typeof properties === "object" && !Array.isArray(properties)) {
    for (const [name, child] of Object.entries(properties as Record<string, unknown>)) {
      if (isMoneyName(name)) found.push(name);
      walk(child, found, depth + 1);
    }
  }
  if (record.items) walk(record.items, found, depth + 1);
}

function isMoneyName(name: string): boolean {
  const parts = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 0);
  return parts.some((part) => MONEY_WORDS.has(part));
}
