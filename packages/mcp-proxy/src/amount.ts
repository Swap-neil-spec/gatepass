const MAJOR = /^(\d{1,12})(?:\.(\d{1,2}))?$/;
const CURRENCY_NAME = /^(currency|currencycode)$/;

export interface ParsedAmount {
  currency: string;
  minor: bigint;
  major: string;
}

export type AmountRead =
  | { ok: true; amount: ParsedAmount | null }
  | { ok: false; reason: "amount_invalid" | "amount_conflict" | "currency_missing" | "amount_missing" };

export function formatMajor(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}

export function parseMajor(value: string): bigint | null {
  const match = MAJOR.exec(value);
  if (!match?.[1]) return null;
  const whole = BigInt(match[1]);
  const frac = (match[2] ?? "").padEnd(2, "0");
  return whole * 100n + BigInt(frac);
}

/**
 * Reads one amount and currency from a tool argument tree.
 * Strings are major units. Integers are minor units when `integerIsMinor` is set,
 * which is how generic API writes (Stripe-style) send money.
 */
export function readAmount(value: unknown, integerIsMinor: boolean): AmountRead {
  const amounts: bigint[] = [];
  const currencies: string[] = [];
  try {
    walk(value, 0, amounts, currencies, integerIsMinor);
  } catch {
    return { ok: false, reason: "amount_invalid" };
  }
  if (amounts.length === 0 && currencies.length === 0) return { ok: true, amount: null };
  if (amounts.length === 0) return { ok: false, reason: "amount_missing" };
  if (currencies.length === 0) return { ok: false, reason: "currency_missing" };
  const minor = amounts[0];
  const currency = currencies[0];
  if (minor === undefined || currency === undefined) return { ok: false, reason: "amount_invalid" };
  if (amounts.some((item) => item !== minor) || currencies.some((item) => item !== currency)) {
    return { ok: false, reason: "amount_conflict" };
  }
  if (minor < 0n) return { ok: false, reason: "amount_invalid" };
  return { ok: true, amount: { currency, minor, major: formatMajor(minor) } };
}

function walk(value: unknown, depth: number, amounts: bigint[], currencies: string[], integerIsMinor: boolean): void {
  if (depth > 8) throw new Error("too_deep");
  if (Array.isArray(value)) {
    for (const item of value) walk(item, depth + 1, amounts, currencies, integerIsMinor);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const name = normalizeKey(key);
    if (isAmountKey(name)) {
      const parsed = parseAmountValue(child, integerIsMinor || name === "amountcents");
      if (parsed === null) throw new Error("amount");
      amounts.push(parsed);
    } else if (CURRENCY_NAME.test(name) && typeof child === "string" && /^[A-Za-z]{3}$/.test(child)) {
      currencies.push(child.toUpperCase());
    }
    if (child && typeof child === "object") walk(child, depth + 1, amounts, currencies, integerIsMinor);
  }
}

function parseAmountValue(value: unknown, integerIsMinor: boolean): bigint | null {
  if (typeof value === "string") return parseMajor(value.trim());
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  if (Number.isInteger(value)) {
    const minor = integerIsMinor ? BigInt(value) : BigInt(value) * 100n;
    return minor;
  }
  const text = value.toFixed(2);
  return parseMajor(text);
}

function isAmountKey(name: string): boolean {
  return name === "amount" || name === "amountcents" || name === "unitamount";
}

export function normalizeKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1$2")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}
