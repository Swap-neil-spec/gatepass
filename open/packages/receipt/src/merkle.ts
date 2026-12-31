import { sha256 as nobleSha256 } from "@noble/hashes/sha256";

export interface SignedTreeHead {
  treeSize: number;
  rootHash: string;
  timestamp: string;
  signerKey: string;
  signature: string;
}

export interface InclusionProof {
  leafIndex: number;
  treeSize: number;
  siblings: string[];
}

export interface ConsistencyProof {
  firstSize: number;
  secondSize: number;
  hashes: string[];
}

export function leafHash(record: Uint8Array | string): string {
  const bytes = typeof record === "string" ? Buffer.from(record, "utf8") : Buffer.from(record);
  return sha256(concat(Uint8Array.of(0x00), bytes));
}

export function nodeHash(left: string, right: string): string {
  return sha256(concat(Uint8Array.of(0x01), Buffer.from(left, "hex"), Buffer.from(right, "hex")));
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function merkleRoot(leaves: string[]): string {
  if (leaves.length === 0) return sha256(new Uint8Array());
  let level = [...leaves];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = level[i + 1];
      next.push(right ? nodeHash(left, right) : left);
    }
    level = next;
  }
  return level[0]!;
}

export function inclusionProof(leaves: string[], leafIndex: number): InclusionProof {
  if (leafIndex < 0 || leafIndex >= leaves.length) throw new Error("leaf");
  const siblings: string[] = [];
  let index = leafIndex;
  let level = [...leaves];
  while (level.length > 1) {
    const sibling = index ^ 1;
    if (sibling < level.length) siblings.push(level[sibling]!);
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = level[i + 1];
      next.push(right ? nodeHash(left, right) : left);
    }
    index = Math.floor(index / 2);
    level = next;
  }
  return { leafIndex, treeSize: leaves.length, siblings };
}

export function verifyInclusion(leaf: string, proof: InclusionProof, rootHash: string): boolean {
  let hash = leaf;
  let index = proof.leafIndex;
  let size = proof.treeSize;
  let cursor = 0;
  while (size > 1) {
    const sibling = index ^ 1;
    if (sibling < size) {
      const siblingHash = proof.siblings[cursor];
      if (!siblingHash) return false;
      hash = index % 2 === 0 ? nodeHash(hash, siblingHash) : nodeHash(siblingHash, hash);
      cursor += 1;
    }
    index = Math.floor(index / 2);
    size = Math.ceil(size / 2);
  }
  return cursor === proof.siblings.length && hash === rootHash;
}

export function consistencyProof(leaves: string[], firstSize: number): ConsistencyProof {
  if (firstSize < 0 || firstSize > leaves.length) throw new Error("size");
  return {
    firstSize,
    secondSize: leaves.length,
    hashes: subproof(leaves, firstSize, true),
  };
}

export function verifyConsistency(firstRoot: string, secondRoot: string, proof: ConsistencyProof): boolean {
  if (proof.firstSize === 0) return proof.secondSize >= 0 && proof.hashes.length === 0;
  if (proof.firstSize === proof.secondSize) return firstRoot === secondRoot && proof.hashes.length === 0;
  if (proof.firstSize > proof.secondSize) return false;
  let fn = proof.firstSize - 1;
  let sn = proof.secondSize - 1;
  while (fn % 2 === 1) {
    fn = Math.floor(fn / 2);
    sn = Math.floor(sn / 2);
  }
  let fr: string;
  let sr: string;
  let hashes = [...proof.hashes];
  if (fn === 0) {
    fr = firstRoot;
    sr = firstRoot;
  } else {
    const first = hashes.shift();
    if (!first) return false;
    fr = first;
    sr = first;
  }
  for (const hash of hashes) {
    if (sn === 0) return false;
    if (fn % 2 === 1 || fn === sn) {
      fr = nodeHash(hash, fr);
      sr = nodeHash(hash, sr);
      while (fn !== 0 && fn % 2 === 0) {
        fn = Math.floor(fn / 2);
        sn = Math.floor(sn / 2);
      }
    } else {
      sr = nodeHash(sr, hash);
    }
    fn = Math.floor(fn / 2);
    sn = Math.floor(sn / 2);
  }
  return sn === 0 && fr === firstRoot && sr === secondRoot;
}

function subproof(leaves: string[], m: number, known: boolean): string[] {
  const n = leaves.length;
  if (m === n) return known ? [] : [merkleRoot(leaves)];
  const k = largestPowerOfTwoLessThan(n);
  if (m <= k) return [...subproof(leaves.slice(0, k), m, known), merkleRoot(leaves.slice(k))];
  return [...subproof(leaves.slice(k), m - k, false), merkleRoot(leaves.slice(0, k))];
}

function largestPowerOfTwoLessThan(n: number): number {
  let k = 1;
  while (k * 2 < n) k *= 2;
  return k;
}

function sha256(bytes: Uint8Array): string {
  return Buffer.from(nobleSha256(bytes)).toString("hex");
}
