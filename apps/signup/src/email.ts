export type Role = "ops" | "compliance" | "builder";

export function isEmail(value: string): boolean {
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeRole(value: unknown): Role | null {
  if (value === "ops" || value === "operator") return "ops";
  if (value === "compliance") return "compliance";
  if (value === "builder") return "builder";
  return null;
}
