export const SIGNUP_PROD = "https://signup.usegatepass.com";

export function signupHref(configured: string | undefined, from?: string, path?: string): string {
  const value = configured?.trim() || SIGNUP_PROD;
  if (!from && !path?.trim()) return value;
  try {
    const url = new URL(value);
    const extra = path?.replace(/^\/+|\/+$/g, "");
    if (extra) {
      const base = url.pathname.replace(/\/$/, "");
      url.pathname = `${base}/${extra}/`;
    }
    if (from) url.searchParams.set("from", from);
    return url.toString();
  } catch {
    return value;
  }
}
