export const RESTRICTED_SYSTEM_CLASSES = ["trading", "payment", "account_modification"] as const;

export type RestrictedSystemClass = (typeof RESTRICTED_SYSTEM_CLASSES)[number];

export function isRestrictedSystemClass(value: unknown): value is RestrictedSystemClass {
  return typeof value === "string" && (RESTRICTED_SYSTEM_CLASSES as readonly string[]).includes(value);
}

export function toolsInRestrictedClass(
  tools: ReadonlyArray<{ name: string; systemClass?: string }>,
): Array<{ name: string; systemClass: RestrictedSystemClass }> {
  const found: Array<{ name: string; systemClass: RestrictedSystemClass }> = [];
  for (const tool of tools) {
    if (tool.systemClass === undefined) continue;
    if (!isRestrictedSystemClass(tool.systemClass)) continue;
    found.push({ name: tool.name, systemClass: tool.systemClass });
  }
  return found;
}
