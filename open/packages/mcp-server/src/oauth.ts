import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { OAuthError, OAuthErrorCode, type AuthInfo, type OAuthMetadata } from "@modelcontextprotocol/server";

export interface TokenClaims {
  iss: string;
  aud: string;
  sub: string;
  scope: string;
  exp: number;
}

export function publicKeyFromPem(pem: string): KeyObject {
  return createPublicKey(pem);
}

export function verifyAccessToken(token: string, input: { publicKey: KeyObject; issuer: string }): AuthInfo {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token is not a JWT");
  }
  let header: { alg?: unknown };
  let claims: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as { alg?: unknown };
    claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token is not readable");
  }
  if (header.alg !== "EdDSA") throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token algorithm is not EdDSA");
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  const signature = Buffer.from(parts[2], "base64url");
  let ok = false;
  try {
    ok = verify(null, signed, input.publicKey, signature);
  } catch {
    ok = false;
  }
  if (!ok) throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token signature does not match");
  if (claims.iss !== input.issuer) throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token issuer does not match");
  if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp)) {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token has no expiry");
  }
  const aud = audience(claims.aud);
  if (!aud) throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token has no resource");
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  const clientId = typeof claims.client_id === "string" ? claims.client_id : sub;
  if (!clientId) throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token has no client");
  const scope = typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [];
  let resource: URL;
  try {
    resource = new URL(aud);
  } catch {
    throw new OAuthError(OAuthErrorCode.InvalidToken, "The access token resource is not a URL");
  }
  return {
    token,
    clientId,
    scopes: scope,
    expiresAt: claims.exp,
    resource,
    extra: { sub: sub || clientId },
  };
}

export function authorizationServerMetadata(issuer: string): OAuthMetadata {
  return {
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["gatepass:approve"],
  } as OAuthMetadata;
}

function audience(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (Array.isArray(value)) {
    const found = value.find((item) => typeof item === "string" && item.length > 0);
    return typeof found === "string" ? found : null;
  }
  return null;
}
