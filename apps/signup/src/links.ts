export const VERIFY_PROD = "https://verify.usegatepass.com";

export function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "";
}

export function resolvePublicUrl(input: {
  configured: string | undefined;
  hostname: string;
  local: string;
  prodDefault?: string;
}): string | null {
  const fromEnv = input.configured?.trim();
  if (fromEnv) return fromEnv;
  if (isLocalHost(input.hostname)) return input.local;
  return input.prodDefault ?? null;
}
