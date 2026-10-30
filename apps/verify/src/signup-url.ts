export const SIGNUP_PROD = "https://signup.usegatepass.com";

export function signupHref(configured: string | undefined): string {
  const value = configured?.trim();
  return value ? value : SIGNUP_PROD;
}
