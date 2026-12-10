const PREFIX = "gp=";
const MAX_TEXT = 12000;

export function encodeShareToken(text: string): string | null {
  if (text.length === 0 || text.length > MAX_TEXT) return null;
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function decodeShareToken(token: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token) || token.length > 20000) return null;
  try {
    const pad = token.length % 4 === 0 ? "" : "=".repeat(4 - (token.length % 4));
    const binary = atob(token.replaceAll("-", "+").replaceAll("_", "/") + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const text = new TextDecoder().decode(bytes);
    if (text.length === 0 || text.length > MAX_TEXT) return null;
    return text;
  } catch {
    return null;
  }
}

export function payloadFromHash(hash: string): string | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!raw.startsWith(PREFIX)) return null;
  return decodeShareToken(raw.slice(PREFIX.length));
}

export function shareUrl(origin: string, pathname: string, text: string | null): string {
  const base = `${origin}${pathname}`;
  if (!text) return base;
  const token = encodeShareToken(text);
  return token ? `${base}#${PREFIX}${token}` : base;
}
