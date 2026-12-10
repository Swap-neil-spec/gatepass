import { LOCAL_VERIFY_ORIGIN, PUBLIC_VERIFY_ORIGIN } from "./names.js";

const PREFIX = "gp=";
const MAX_TEXT = 12000;

/** Same encoding as apps/verify/src/share.ts. A test locks the two together. */
export function encodeShareToken(text: string): string | null {
  if (text.length === 0 || text.length > MAX_TEXT) return null;
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function verifyUrls(recordJson: string): { publicUrl: string | null; localUrl: string | null } {
  const token = encodeShareToken(recordJson);
  if (!token) return { publicUrl: null, localUrl: null };
  const fragment = `#${PREFIX}${token}`;
  return {
    publicUrl: `${PUBLIC_VERIFY_ORIGIN}/${fragment}`,
    localUrl: `${LOCAL_VERIFY_ORIGIN}/${fragment}`,
  };
}
