import { actionParametersDigest, base64urlDecode, exactActionChallenge, type ExactAction, type PasskeyAssertion } from "@gatepass/kit";
import { sha256 } from "@noble/hashes/sha256";

export function challengeBinds(assertion: PasskeyAssertion, action: ExactAction, nonce: Uint8Array): boolean {
  const clientBytes = base64urlDecode(assertion.clientDataJSON);
  if (!clientBytes) return false;
  let challenge = "";
  let keys: string[] = [];
  try {
    const client = JSON.parse(new TextDecoder().decode(clientBytes)) as Record<string, unknown>;
    keys = Object.keys(client);
    if (typeof client.challenge !== "string") return false;
    challenge = client.challenge;
  } catch {
    return false;
  }
  if (keys.some((key) => key !== "type" && key !== "challenge" && key !== "origin" && key !== "crossOrigin")) return false;
  const raw = base64urlDecode(challenge);
  let expected: Uint8Array;
  try {
    expected = exactActionChallenge(action, nonce);
  } catch {
    return false;
  }
  if (!raw || raw.length !== expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (raw[i] !== expected[i]) return false;
  }
  return assertion.parametersDigest === actionParametersDigest(action).hex;
}

export async function verifyBrowserSignature(assertion: PasskeyAssertion, publicKey: string): Promise<boolean> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return false;
  const spki = base64urlDecode(publicKey);
  const auth = base64urlDecode(assertion.authenticatorData);
  const client = base64urlDecode(assertion.clientDataJSON);
  const signature = base64urlDecode(assertion.signature);
  if (!spki || !auth || !client || !signature) return false;
  const raw = signature.length === 64 ? signature : derToRaw(signature);
  if (!raw) return false;
  const hash = sha256(client);
  const signed = new Uint8Array(auth.length + hash.length);
  signed.set(auth, 0);
  signed.set(hash, auth.length);
  try {
    const key = await subtle.importKey("spki", bytes(spki), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, bytes(raw), bytes(signed));
  } catch {
    return false;
  }
}

function derToRaw(der: Uint8Array): Uint8Array | null {
  if (der[0] !== 0x30 || der.length < 8) return null;
  const length = der[1] ?? 0;
  if (length & 0x80 || length !== der.length - 2) return null;
  let index = 2;
  const r = readInt(der, index);
  if (!r) return null;
  index = r.next;
  const s = readInt(der, index);
  if (!s || s.next !== der.length) return null;
  const out = new Uint8Array(64);
  if (!write32(out, 0, r.bytes) || !write32(out, 32, s.bytes)) return null;
  return out;
}

function readInt(der: Uint8Array, index: number): { bytes: Uint8Array; next: number } | null {
  if (der[index] !== 0x02) return null;
  const length = der[index + 1] ?? 0;
  const start = index + 2;
  const next = start + length;
  if (length === 0 || next > der.length) return null;
  return { bytes: der.subarray(start, next), next };
}

function write32(out: Uint8Array, offset: number, value: Uint8Array): boolean {
  const body = value[0] === 0 ? value.subarray(1) : value;
  if (body.length === 0 || body.length > 32) return false;
  out.set(body, offset + 32 - body.length);
  return true;
}

function bytes(value: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(value.byteLength);
  new Uint8Array(copy).set(value);
  return copy;
}
