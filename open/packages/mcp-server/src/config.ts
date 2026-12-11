import { randomBytes } from "@gatepass/receipt";

export interface ServerConfig {
  transport: "stdio" | "http";
  host: string;
  port: number;
  publicBase: string;
  resourceUrl: string;
  oauth: "required" | "off";
  issuer: string;
  oauthPublicKeyPem: string | null;
  approverUrl: string;
  passkeyOrigins: string[];
  rpId: string;
  stateSecret: string;
  signingKey: Uint8Array;
  approvalWindowMs: number;
  newRequestLimit: number;
  namespaceId: string;
  profileId: string;
  playbookId: string;
  playbookVersion: string;
  policyId: string;
  policyVersion: string;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const transport = env.GATEPASS_TRANSPORT === "http" ? "http" : "stdio";
  const host = env.GATEPASS_HOST ?? "127.0.0.1";
  const port = numberEnv(env.GATEPASS_PORT, 8787);
  const publicBase = (env.GATEPASS_PUBLIC_BASE ?? `http://${host}:${port}`).replace(/\/$/, "");
  const resourceUrl = env.GATEPASS_RESOURCE_URL ?? `${publicBase}/mcp`;
  const remote = host !== "127.0.0.1" && host !== "localhost" && host !== "::1";
  const oauth = env.GATEPASS_OAUTH === "required" || (env.GATEPASS_OAUTH !== "off" && remote) ? "required" : "off";
  if (oauth === "required" && !env.GATEPASS_OAUTH_PUBLIC_KEY) {
    throw new Error("GATEPASS_OAUTH_PUBLIC_KEY is required when OAuth is on");
  }
  const stateSecret = env.GATEPASS_STATE_SECRET ?? bytesToHex(randomBytes(32));
  if (Buffer.byteLength(stateSecret) < 32) throw new Error("GATEPASS_STATE_SECRET must be at least 32 bytes");
  return {
    transport,
    host,
    port,
    publicBase,
    resourceUrl,
    oauth,
    issuer: env.GATEPASS_OAUTH_ISSUER ?? "https://auth.usegatepass.com",
    oauthPublicKeyPem: env.GATEPASS_OAUTH_PUBLIC_KEY ?? null,
    approverUrl: env.GATEPASS_APPROVER_URL ?? "http://localhost:4177",
    passkeyOrigins: (env.GATEPASS_PASSKEY_ORIGINS ?? "http://localhost:4177,http://localhost:4174").split(",").map((item) => item.trim()).filter(Boolean),
    rpId: env.GATEPASS_RP_ID ?? "localhost",
    stateSecret,
    signingKey: env.GATEPASS_SIGNING_KEY ? hexToBytes(env.GATEPASS_SIGNING_KEY) : randomBytes(32),
    approvalWindowMs: numberEnv(env.GATEPASS_APPROVAL_WINDOW_MS, 300_000),
    newRequestLimit: numberEnv(env.GATEPASS_NEW_REQUEST_LIMIT, 30),
    namespaceId: env.GATEPASS_NAMESPACE_ID ?? "gatepass",
    profileId: env.GATEPASS_PROFILE_ID ?? "mcp-approval",
    playbookId: env.GATEPASS_PLAYBOOK_ID ?? "mcp-exact",
    playbookVersion: env.GATEPASS_PLAYBOOK_VERSION ?? "2026-12-11",
    policyId: env.GATEPASS_POLICY_ID ?? "mcp-exact",
    policyVersion: env.GATEPASS_POLICY_VERSION ?? "2026-12-11",
  };
}

function numberEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error("invalid_number");
  return parsed;
}

function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("GATEPASS_SIGNING_KEY must be 32 bytes of hex");
  return new Uint8Array(Buffer.from(hex, "hex"));
}
