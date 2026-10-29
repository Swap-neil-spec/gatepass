export type Role = "builder" | "operator" | "investor";

const ROLES = new Set<Role>(["builder", "operator", "investor"]);

export function isEmail(value: string): boolean {
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizeRole(value: unknown): Role | null {
  return typeof value === "string" && ROLES.has(value as Role) ? (value as Role) : null;
}
