import {
  DEMO_APPROVER_ID,
  PASSKEY_RP_ID,
  actionParametersDigest,
  base64url,
  base64urlDecode,
  exactActionChallenge,
  passkeyAssertionFromBrowser,
  type ApproverPasskey,
  type ExactAction,
  type PasskeyAssertion,
} from "@gatepass/kit";

const STORE = "gp-approver-credential";

interface StoredCredential {
  credentialId: string;
  publicKey: string;
}

export async function signExactAction(action: ExactAction, nonce: Uint8Array): Promise<{
  assertion: PasskeyAssertion;
  registration: ApproverPasskey;
}> {
  if (location.hostname !== "localhost") {
    throw new Error("Open http://localhost. An IP address cannot host this ceremony.");
  }
  if (!window.PublicKeyCredential) throw new Error("This browser has no passkey.");
  const credential = await ensureCredential();
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: arrayBuffer(exactActionChallenge(action, nonce)),
      rpId: PASSKEY_RP_ID,
      allowCredentials: [{ type: "public-key", id: arrayBuffer(credential.rawId) }],
      userVerification: "required",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!assertion || assertion.type !== "public-key") throw new Error("The passkey did not sign.");
  const response = assertion.response as AuthenticatorAssertionResponse;
  const packed = passkeyAssertionFromBrowser({
    credentialId: bytes(assertion.rawId),
    authenticatorData: bytes(response.authenticatorData),
    clientDataJSON: bytes(response.clientDataJSON),
    signature: bytes(response.signature),
    parametersDigest: actionParametersDigest(action).hex,
    origin: location.origin,
  });
  return { assertion: packed, registration: credential.registration };
}

async function ensureCredential(): Promise<{ rawId: Uint8Array; registration: ApproverPasskey }> {
  const stored = readStored();
  if (stored) {
    const rawId = base64urlDecode(stored.credentialId);
    if (!rawId) throw new Error("The saved passkey id is not valid.");
    return { rawId: bytes(rawId), registration: toRegistration(stored) };
  }
  const userId = crypto.getRandomValues(new Uint8Array(16));
  const created = (await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { id: PASSKEY_RP_ID, name: "GatePass Approver" },
      user: { id: userId, name: "ops@localhost", displayName: "J. Rivera" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      timeout: 60_000,
      attestation: "none",
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
    },
  })) as PublicKeyCredential | null;
  if (!created || created.type !== "public-key") throw new Error("No passkey was created.");
  const response = created.response as AuthenticatorAttestationResponse;
  const spki = response.getPublicKey();
  if (!spki) throw new Error("This passkey did not share a public key.");
  const storedNext: StoredCredential = {
    credentialId: base64url(bytes(created.rawId)),
    publicKey: base64url(bytes(spki)),
  };
  sessionStorage.setItem(STORE, JSON.stringify(storedNext));
  return { rawId: bytes(created.rawId), registration: toRegistration(storedNext) };
}

function toRegistration(stored: StoredCredential): ApproverPasskey {
  return {
    approverId: DEMO_APPROVER_ID,
    credentialId: stored.credentialId,
    publicKey: stored.publicKey,
    alg: -7,
    revoked: false,
  };
}

function readStored(): StoredCredential | null {
  const raw = sessionStorage.getItem(STORE);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as StoredCredential;
    if (typeof value.credentialId !== "string" || typeof value.publicKey !== "string") return null;
    return value;
  } catch {
    return null;
  }
}

function bytes(value: ArrayBuffer | Uint8Array): Uint8Array {
  return value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array(value);
}

function arrayBuffer(value: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(value.byteLength);
  new Uint8Array(copy).set(value);
  return copy;
}
