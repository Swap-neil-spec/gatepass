/** OKLCH swatches. packages/ui/src/ui.css must use these exact color strings. */
export interface Swatch {
  name: string;
  css: string;
  l: number;
  c: number;
  h: number;
}

function swatch(name: string, l: number, c: number, h: number): Swatch {
  return { name, css: `oklch(${l} ${c} ${h})`, l, c, h };
}

export const lightSwatches = {
  bg: swatch("light.bg", 0.975, 0.004, 260),
  surface: swatch("light.surface", 0.995, 0.002, 260),
  sunken: swatch("light.sunken", 0.965, 0.006, 260),
  ink: swatch("light.ink", 0.21, 0.02, 262),
  muted: swatch("light.muted", 0.4, 0.02, 262),
  faint: swatch("light.faint", 0.42, 0.018, 262),
  line: swatch("light.line", 0.64, 0.012, 262),
  lineStrong: swatch("light.lineStrong", 0.55, 0.02, 262),
  accent: swatch("light.accent", 0.42, 0.13, 262),
  valid: swatch("light.valid", 0.36, 0.08, 155),
  validBg: swatch("light.validBg", 0.955, 0.025, 155),
  widened: swatch("light.widened", 0.38, 0.09, 58),
  widenedBg: swatch("light.widenedBg", 0.96, 0.03, 80),
  revoked: swatch("light.revoked", 0.32, 0.02, 262),
  revokedBg: swatch("light.revokedBg", 0.945, 0.006, 262),
  tampered: swatch("light.tampered", 0.38, 0.12, 330),
  tamperedBg: swatch("light.tamperedBg", 0.955, 0.03, 330),
  denied: swatch("light.denied", 0.4, 0.16, 27),
  deniedBg: swatch("light.deniedBg", 0.96, 0.03, 27),
  held: swatch("light.held", 0.4, 0.08, 70),
  heldBg: swatch("light.heldBg", 0.96, 0.03, 85),
  pending: swatch("light.pending", 0.4, 0.08, 70),
  pendingBg: swatch("light.pendingBg", 0.96, 0.03, 85),
  expired: swatch("light.expired", 0.38, 0.015, 262),
  expiredBg: swatch("light.expiredBg", 0.945, 0.006, 262),
} as const;

export const darkSwatches = {
  bg: swatch("dark.bg", 0.185, 0.012, 262),
  surface: swatch("dark.surface", 0.225, 0.014, 262),
  sunken: swatch("dark.sunken", 0.16, 0.012, 262),
  ink: swatch("dark.ink", 0.96, 0.006, 262),
  muted: swatch("dark.muted", 0.8, 0.015, 262),
  faint: swatch("dark.faint", 0.76, 0.014, 262),
  line: swatch("dark.line", 0.55, 0.015, 262),
  lineStrong: swatch("dark.lineStrong", 0.62, 0.02, 262),
  accent: swatch("dark.accent", 0.75, 0.09, 262),
  valid: swatch("dark.valid", 0.88, 0.07, 155),
  validBg: swatch("dark.validBg", 0.3, 0.04, 155),
  widened: swatch("dark.widened", 0.88, 0.07, 75),
  widenedBg: swatch("dark.widenedBg", 0.32, 0.04, 60),
  revoked: swatch("dark.revoked", 0.88, 0.01, 262),
  revokedBg: swatch("dark.revokedBg", 0.32, 0.012, 262),
  tampered: swatch("dark.tampered", 0.86, 0.08, 330),
  tamperedBg: swatch("dark.tamperedBg", 0.3, 0.06, 330),
  denied: swatch("dark.denied", 0.86, 0.09, 27),
  deniedBg: swatch("dark.deniedBg", 0.32, 0.07, 27),
  held: swatch("dark.held", 0.88, 0.06, 85),
  heldBg: swatch("dark.heldBg", 0.32, 0.04, 75),
  pending: swatch("dark.pending", 0.88, 0.06, 85),
  pendingBg: swatch("dark.pendingBg", 0.32, 0.04, 75),
  expired: swatch("dark.expired", 0.82, 0.01, 262),
  expiredBg: swatch("dark.expiredBg", 0.3, 0.01, 262),
} as const;

export interface ContrastPair {
  name: string;
  fg: Swatch;
  bg: Swatch;
  min: number;
}

function pair(name: string, fg: Swatch, bg: Swatch, min: number): ContrastPair {
  return { name, fg, bg, min };
}

export const contrastPairs: ContrastPair[] = [
  pair("light ink on bg", lightSwatches.ink, lightSwatches.bg, 4.5),
  pair("light muted on bg", lightSwatches.muted, lightSwatches.bg, 4.5),
  pair("light faint on surface", lightSwatches.faint, lightSwatches.surface, 4.5),
  pair("light ink on surface", lightSwatches.ink, lightSwatches.surface, 4.5),
  pair("light accent on bg", lightSwatches.accent, lightSwatches.bg, 4.5),
  pair("light hairline on surface", lightSwatches.line, lightSwatches.surface, 3),
  pair("light border on surface", lightSwatches.lineStrong, lightSwatches.surface, 3),
  pair("light valid chip", lightSwatches.valid, lightSwatches.validBg, 4.5),
  pair("light widened chip", lightSwatches.widened, lightSwatches.widenedBg, 4.5),
  pair("light revoked chip", lightSwatches.revoked, lightSwatches.revokedBg, 4.5),
  pair("light tampered chip", lightSwatches.tampered, lightSwatches.tamperedBg, 4.5),
  pair("light denied chip", lightSwatches.denied, lightSwatches.deniedBg, 4.5),
  pair("light held chip", lightSwatches.held, lightSwatches.heldBg, 4.5),
  pair("light pending chip", lightSwatches.pending, lightSwatches.pendingBg, 4.5),
  pair("light expired chip", lightSwatches.expired, lightSwatches.expiredBg, 4.5),
  pair("light valid on surface", lightSwatches.valid, lightSwatches.surface, 4.5),
  pair("light tampered on surface", lightSwatches.tampered, lightSwatches.surface, 4.5),
  pair("dark ink on bg", darkSwatches.ink, darkSwatches.bg, 4.5),
  pair("dark muted on surface", darkSwatches.muted, darkSwatches.surface, 4.5),
  pair("dark faint on surface", darkSwatches.faint, darkSwatches.surface, 4.5),
  pair("dark accent on bg", darkSwatches.accent, darkSwatches.bg, 4.5),
  pair("dark hairline on surface", darkSwatches.line, darkSwatches.surface, 3),
  pair("dark border on surface", darkSwatches.lineStrong, darkSwatches.surface, 3),
  pair("dark valid chip", darkSwatches.valid, darkSwatches.validBg, 4.5),
  pair("dark widened chip", darkSwatches.widened, darkSwatches.widenedBg, 4.5),
  pair("dark revoked chip", darkSwatches.revoked, darkSwatches.revokedBg, 4.5),
  pair("dark tampered chip", darkSwatches.tampered, darkSwatches.tamperedBg, 4.5),
  pair("dark denied chip", darkSwatches.denied, darkSwatches.deniedBg, 4.5),
  pair("dark held chip", darkSwatches.held, darkSwatches.heldBg, 4.5),
  pair("dark pending chip", darkSwatches.pending, darkSwatches.pendingBg, 4.5),
  pair("dark expired chip", darkSwatches.expired, darkSwatches.expiredBg, 4.5),
  pair("dark primary button", darkSwatches.bg, darkSwatches.ink, 4.5),
  pair("light primary button", lightSwatches.bg, lightSwatches.ink, 4.5),
];

export const typeScale = {
  xs: "0.75rem",
  sm: "0.8125rem",
  md: "0.875rem",
  base: "0.9375rem",
  lg: "1.0625rem",
  xl: "1.25rem",
  "2xl": "1.75rem",
  "3xl": "2.25rem",
  hero: "2.75rem",
} as const;

export const spaceScale = [4, 8, 12, 16, 20, 24, 32, 40, 56, 80] as const;

export const radii = {
  xs: "4px",
  sm: "6px",
  md: "8px",
  lg: "12px",
  xl: "16px",
  pill: "999px",
} as const;

export const motion = {
  fast: "120ms",
  base: "180ms",
  slow: "280ms",
  ease: "cubic-bezier(0.2, 0, 0, 1)",
} as const;

export const allSwatches: Swatch[] = [
  ...Object.values(lightSwatches),
  ...Object.values(darkSwatches),
];
