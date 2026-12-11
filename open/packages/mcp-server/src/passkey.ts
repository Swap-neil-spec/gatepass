import { createHash, createPublicKey, verify } from "node:crypto";
import { exactActionChallenge, type ExactAction } from "@gatepass/receipt";

export interface PostedAssertion {
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
  publicKey: string;
}

const B64URL = /^[A-Za-z0-9_-]+$/;
const CLIENT_DATA_KEYS = new Set(["type", "challenge", "origin", "crossOrigin"]);

/** The relying party id is the approver origin's hostname. One origin, no list. */
export function passkeyBinding(approverUrl: string): { origin: string; rpId: string } {
  const url = new URL(approverUrl);
  if (url.username !== "" || url.password !== "" || url.hash !== "") throw new Error("origin");
  const localhost = url.protocol === "http:" && url.hostname === "localhost";
  if (url.protocol !== "https:" && !localhost) throw new Error("origin");
  return { origin: url.origin, rpId: url.hostname };
}

export function verifyPasskeyAssertion(input: {
  assertion: PostedAssertion;
  action: ExactAction;
  nonce: Uint8Array;
  origin: string;
  rpId: string;
}): boolean {
  const clientBytes = fromB64url(input.assertion.clientDataJSON);
  const authBytes = fromB64url(input.assertion.authenticatorData);
  const sigBytes = fromB64url(input.assertion.signature);
  const spki = fromB64url(input.assertion.publicKey);
  if (!clientBytes || !authBytes || !sigBytes || !spki || authBytes.length < 37) return false;
  let client: Record<string, unknown>;
  try {
    client = JSON.parse(new TextDecoder().decode(clientBytes)) as Record<string, unknown>;
  } catch {
    return false;
  }
  if (Object.keys(client).some((key) => !CLIENT_DATA_KEYS.has(key))) return false;
  if (client.type !== "webauthn.get" || typeof client.challenge !== "string" || typeof client.origin !== "string") return false;
  if (client.crossOrigin !== false) return false;
  if (client.origin !== input.origin) return false;
  if (input.rpId !== originHost(input.origin)) return false;
  const challenge = fromB64url(client.challenge);
  let expected: Uint8Array;
  try {
    expected = exactActionChallenge(input.action, input.nonce);
  } catch {
    return false;
  }
  if (!challenge || challenge.length !== expected.length || !challenge.equals(expected)) return false;
  const rpHash = createHash("sha256").update(input.rpId).digest();
  if (!rpHash.equals(authBytes.subarray(0, 32))) return false;
  const flags = authBytes[32] ?? 0;
  if ((flags & 0x05) !== 0x05) return false;
  const signed = Buffer.concat([authBytes, createHash("sha256").update(clientBytes).digest()]);
  let key: ReturnType<typeof createPublicKey>;
  try {
    key = createPublicKey({ key: spki, format: "der", type: "spki" });
  } catch {
    return false;
  }
  if (verifyQuiet(signed, key, sigBytes)) return true;
  if (sigBytes.length !== 64) return false;
  return verifyQuiet(signed, key, derFromRaw(sigBytes));
}

function verifyQuiet(signed: Buffer, key: ReturnType<typeof createPublicKey>, signature: Buffer): boolean {
  try {
    return verify("sha256", signed, key, signature);
  } catch {
    return false;
  }
}

export function fromB64url(value: string): Buffer | null {
  if (!B64URL.test(value) || value.length > 16384) return null;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.length === 0 || bytes.toString("base64url") !== value) return null;
    return bytes;
  } catch {
    return null;
  }
}

export function toB64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function derFromRaw(raw: Buffer): Buffer {
  const body = Buffer.concat([derInt(raw.subarray(0, 32)), derInt(raw.subarray(32))]);
  return Buffer.concat([Buffer.from([0x30, body.length]), body]);
}

function originHost(origin: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    return "";
  }
}

function derInt(part: Buffer): Buffer {
  let start = 0;
  while (start < part.length - 1 && part[start] === 0) start += 1;
  let slice = part.subarray(start);
  if ((slice[0] ?? 0) & 0x80) slice = Buffer.concat([Buffer.from([0]), slice]);
  return Buffer.concat([Buffer.from([0x02, slice.length]), slice]);
}
