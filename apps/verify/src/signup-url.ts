export const SIGNUP_PROD = "https://signup.usegatepass.com";

export function signupHref(configured: string | undefined, from?: string): string {
  const value = configured?.trim() || SIGNUP_PROD;
  if (!from) return value;
  try {
    const url = new URL(value);
    url.searchParams.set("from", from);
    return url.toString();
  } catch {
    return value;
  }
}
