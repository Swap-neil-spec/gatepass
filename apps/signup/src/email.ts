export type Role = "ops" | "compliance" | "builder" | "finance" | "other";

export function isEmail(value: string): boolean {
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeRole(value: unknown): Role | null {
  if (value === "ops" || value === "operator") return "ops";
  if (value === "compliance" || value === "security") return "compliance";
  if (value === "builder") return "builder";
  if (value === "finance") return "finance";
  if (value === "other") return "other";
  return null;
}

export function clipText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}
