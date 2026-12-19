import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import test from "node:test";
import { consistencyProof, inclusionProof, leafHash, merkleRoot, verifyConsistency, verifyInclusion } from "../src/merkle.js";
import { getVerifyBackend, randomBytes, setVerifyBackend, signText, verifyNoble, verifyText, publicKeyHex } from "../src/crypto.js";

test("node-crypto and noble verify the same signature", () => {
  const key = randomBytes(32);
  const text = "gatepass-vector";
  const signature = signText(text, key);
  const pub = publicKeyHex(key);
  setVerifyBackend("node-crypto");
  assert.equal(verifyText(text, signature, pub), true);
  setVerifyBackend("noble");
  assert.equal(verifyText(text, signature, pub), true);
  assert.equal(verifyNoble(text, signature, pub), true);
  setVerifyBackend("node-crypto");
  assert.equal(getVerifyBackend(), "node-crypto");
});

test("inclusion and consistency proofs verify", () => {
  const leaves = ["a", "b", "c", "d", "e"].map((item) => leafHash(item));
  const root = merkleRoot(leaves);
  for (let i = 0; i < leaves.length; i += 1) {
    assert.equal(verifyInclusion(leaves[i]!, inclusionProof(leaves, i), root), true);
  }
  const first = merkleRoot(leaves.slice(0, 3));
  const proof = consistencyProof(leaves, 3);
  assert.equal(verifyConsistency(first, root, proof), true);
  mkdirSync(new URL("../../../../spec/vectors/", import.meta.url), { recursive: true });
  const vectors = {
    leaves,
    root,
    inclusion: inclusionProof(leaves, 2),
    firstRoot: first,
    consistency: proof,
  };
  writeFileSync(new URL("../../../../spec/vectors/merkle.json", import.meta.url), `${JSON.stringify(vectors, null, 2)}\n`);
  const loaded = JSON.parse(readFileSync(new URL("../../../../spec/vectors/merkle.json", import.meta.url), "utf8")) as typeof vectors;
  assert.equal(verifyInclusion(loaded.leaves[2]!, loaded.inclusion, loaded.root), true);
});
