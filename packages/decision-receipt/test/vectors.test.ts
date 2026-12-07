import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromB64 } from "../src/ed25519.js";
import { verifyDecision, verifyOutcome, type TrustPolicy } from "../src/verify.js";

const vectors = new URL("../fixtures/vectors/", import.meta.url);
const cose = new URL("../fixtures/cose/", import.meta.url);
const gateB64 = "TWfs75IN1In3CNI8TnyIOUHgtwilOPGcRFQLJ670CJc=";
const observerB64 = "4hDsi5TCL+A+9SB7k2l4EkY7XePUheE+zE9mBazt2Fs=";
const gate = fromB64(gateB64);
const observer = fromB64(observerB64);
const policy = JSON.parse(readFileSync(new URL("trust-policy.json", vectors), "utf8")) as TrustPolicy;

function bytes(base: URL, name: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(name, base)));
}

test("Appendix A.3 DSSE vectors", () => {
  const action1 = bytes(vectors, "v1-action.txt");
  const approval = bytes(vectors, "v1-approval-record.json");
  const good = verifyDecision({
    bytes: bytes(vectors, "v1-approval-good.dsse.json"),
    binding: "dsse",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:01:00Z",
    audience: "observer-1",
    nonce: "dec-0001",
    kase: "approval",
    action: action1,
    approval,
  });
  assert.equal(good.ok, true, good.message);
  assert.equal(good.contentRoot, "2e08be4d82c086f229975c73dc8970c53cf844ebbf06782783698949bdb2f972");

  const bad = verifyDecision({
    bytes: bytes(vectors, "v1-approval-bad.dsse.json"),
    binding: "dsse",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:01:00Z",
    audience: "observer-1",
    nonce: "dec-0001",
    kase: "approval",
    action: action1,
    approval,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.step, "step 3");

  const action2 = bytes(vectors, "v2-action.txt");
  const declined = verifyDecision({
    bytes: bytes(vectors, "v2-declined-good.dsse.json"),
    binding: "dsse",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:06:00Z",
    audience: "observer-1",
    nonce: "dec-0002",
    kase: "declined",
    action: action2,
  });
  assert.equal(declined.ok, true, declined.message);
  assert.equal(declined.contentRoot, "4b7264472e90283ab6be08c7b2b94cc8e06957259828fcc4ead04c7f63d26764");

  const declinedBad = verifyDecision({
    bytes: bytes(vectors, "v2-declined-bad.dsse.json"),
    binding: "dsse",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:06:00Z",
    audience: "observer-1",
    nonce: "dec-0002",
    kase: "declined",
    action: action2,
  });
  assert.equal(declinedBad.step, "step 4");

  const numbered = verifyDecision({
    bytes: bytes(vectors, "v2-num.dsse.json"),
    binding: "dsse",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:06:00Z",
    audience: "observer-1",
    nonce: "dec-0002",
    kase: "declined",
    action: action2,
  });
  assert.equal(numbered.ok, true, numbered.message);

  const effect = bytes(vectors, "v3-effect.json");
  const executed = verifyOutcome({
    bytes: bytes(vectors, "v3-outcome-good.dsse.json"),
    binding: "dsse",
    publicKey: observer,
    publicKeyB64: observerB64,
    policy,
    executorId: "forge:agent-42-bot",
    effect,
    decisionBytes: bytes(vectors, "v3-decision.dsse.json"),
    decisionBinding: "dsse",
    decisionPublicKey: gate,
    decisionPublicKeyB64: gateB64,
    decisionSigner: "gate-1",
    t: "2026-10-15T09:11:00Z",
    decisionAudience: "observer-1",
    decisionNonce: "dec-0003",
  });
  assert.equal(executed.ok, true, `${executed.step} ${executed.message}`);
  assert.match(executed.message, /6dbf32aa17c9f4bae17fe423e063ea472aa14f556a320383267e6cd2c43057f4/);

  const executedBad = verifyOutcome({
    bytes: bytes(vectors, "v3-outcome-bad.dsse.json"),
    binding: "dsse",
    publicKey: observer,
    publicKeyB64: observerB64,
    policy,
    executorId: "forge:agent-42-bot",
    effect,
    decisionBytes: bytes(vectors, "v3-decision.dsse.json"),
    decisionBinding: "dsse",
    decisionPublicKey: gate,
    decisionPublicKeyB64: gateB64,
    decisionSigner: "gate-1",
    t: "2026-10-15T09:11:00Z",
    decisionAudience: "observer-1",
    decisionNonce: "dec-0003",
  });
  assert.equal(executedBad.step, "outcome step 4");
});

test("Appendix B COSE vectors for the three cases", () => {
  const action1 = bytes(vectors, "v1-action.txt");
  const approval = bytes(vectors, "v1-approval-record.json");
  const c1 = verifyDecision({
    bytes: bytes(cose, "c1-good.cose"),
    binding: "cose",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:01:00Z",
    audience: "observer-1",
    nonce: "dec-0001",
    kase: "approval",
    action: action1,
    approval,
  });
  assert.equal(c1.ok, true, `${c1.step} ${c1.message}`);
  assert.equal(c1.contentRoot, "5bfc3d176b84b5a0878062eb42a78e824427c53cc38a1a72ccc149d170737d1d");

  const c1sig = verifyDecision({
    bytes: bytes(cose, "c1-s3.cose"),
    binding: "cose",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:01:00Z",
    audience: "observer-1",
    nonce: "dec-0001",
    kase: "approval",
    action: action1,
    approval,
  });
  assert.equal(c1sig.step, "step 3");

  const action2 = bytes(vectors, "v2-action.txt");
  const c2 = verifyDecision({
    bytes: bytes(cose, "c2-good.cose"),
    binding: "cose",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:06:00Z",
    audience: "observer-1",
    nonce: "dec-0002",
    kase: "declined",
    action: action2,
  });
  assert.equal(c2.ok, true, `${c2.step} ${c2.message}`);

  const c2step1 = verifyDecision({
    bytes: bytes(cose, "c2-s1.cose"),
    binding: "cose",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:06:00Z",
    audience: "observer-1",
    nonce: "dec-0002",
    kase: "declined",
    action: action2,
  });
  assert.equal(c2step1.step, "step 1");

  const c2step4 = verifyDecision({
    bytes: bytes(cose, "c2-s4-space.cose"),
    binding: "cose",
    publicKey: gate,
    publicKeyB64: gateB64,
    policy,
    signer: "gate-1",
    t: "2026-10-15T09:06:00Z",
    audience: "observer-1",
    nonce: "dec-0002",
    kase: "declined",
    action: action2,
  });
  assert.equal(c2step4.step, "step 4");

  const effect = bytes(vectors, "v3-effect.json");
  const c3 = verifyOutcome({
    bytes: bytes(cose, "c3-outcome-good.cose"),
    binding: "cose",
    publicKey: observer,
    publicKeyB64: observerB64,
    policy,
    executorId: "forge:agent-42-bot",
    effect,
    decisionBytes: bytes(cose, "c3-decision.cose"),
    decisionBinding: "cose",
    decisionPublicKey: gate,
    decisionPublicKeyB64: gateB64,
    decisionSigner: "gate-1",
    t: "2026-10-15T09:11:00Z",
    decisionAudience: "observer-1",
    decisionNonce: "dec-0003",
  });
  assert.equal(c3.ok, true, `${c3.step} ${c3.message}`);

  const mixed = verifyOutcome({
    bytes: bytes(cose, "c3-outcome-mixed.cose"),
    binding: "cose",
    publicKey: observer,
    publicKeyB64: observerB64,
    policy,
    executorId: "forge:agent-42-bot",
    effect,
    decisionBytes: bytes(vectors, "v3-decision.dsse.json"),
    decisionBinding: "dsse",
    decisionPublicKey: gate,
    decisionPublicKeyB64: gateB64,
    decisionSigner: "gate-1",
    t: "2026-10-15T09:11:00Z",
    decisionAudience: "observer-1",
    decisionNonce: "dec-0003",
  });
  assert.equal(mixed.ok, true, `${mixed.step} ${mixed.message}`);

  const wrongType = verifyOutcome({
    bytes: bytes(cose, "c3o-o2-type.cose"),
    binding: "cose",
    publicKey: observer,
    publicKeyB64: observerB64,
    policy,
    executorId: "forge:agent-42-bot",
    effect,
    decisionBytes: bytes(cose, "c3-decision.cose"),
    decisionBinding: "cose",
    decisionPublicKey: gate,
    decisionPublicKeyB64: gateB64,
    decisionSigner: "gate-1",
    t: "2026-10-15T09:11:00Z",
    decisionAudience: "observer-1",
    decisionNonce: "dec-0003",
  });
  assert.equal(wrongType.step, "outcome step 2");
});
