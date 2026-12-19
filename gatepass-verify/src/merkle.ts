import { createHash } from "node:crypto";

export function leafHash(record: string): string {
  return createHash("sha256").update(Buffer.concat([Buffer.from([0x00]), Buffer.from(record, "utf8")])).digest("hex");
}

export function nodeHash(left: string, right: string): string {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from([0x01]), Buffer.from(left, "hex"), Buffer.from(right, "hex")]))
    .digest("hex");
}

export function verifyInclusion(leaf: string, proof: { leafIndex: number; treeSize: number; siblings: string[] }, rootHash: string): boolean {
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
