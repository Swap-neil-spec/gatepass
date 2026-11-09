import { GOLDEN_VERIFY_URL } from "../../verify/src/golden-url.js";

export const VERIFY_PROD = "https://verify.usegatepass.com";
export const SIGNUP_PROD = "https://signup.usegatepass.com";

export function originFrom(configured: string | undefined, fallback: string): string {
  const value = configured?.trim();
  return (value || fallback).replace(/\/$/, "");
}

function envValue(name: "GATEPASS_VERIFY_URL" | "GATEPASS_SIGNUP_URL"): string | undefined {
  const env = (import.meta as { env?: { GATEPASS_VERIFY_URL?: string; GATEPASS_SIGNUP_URL?: string } }).env;
  return env?.[name];
}

export function verifyOrigin(): string {
  return originFrom(envValue("GATEPASS_VERIFY_URL"), VERIFY_PROD);
}

export function signupOrigin(): string {
  return originFrom(envValue("GATEPASS_SIGNUP_URL"), SIGNUP_PROD);
}

export function goldenSampleUrl(): string {
  const hash = GOLDEN_VERIFY_URL.slice(GOLDEN_VERIFY_URL.indexOf("#"));
  return `${verifyOrigin()}/${hash}`;
}
