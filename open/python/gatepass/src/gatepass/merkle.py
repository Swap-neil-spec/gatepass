"""RFC 6962 Merkle tree over record payload hashes."""

from __future__ import annotations

import hashlib
from typing import Iterable


def leaf_hash(record: bytes | str) -> str:
    data = record.encode("utf-8") if isinstance(record, str) else record
    return hashlib.sha256(b"\x00" + data).hexdigest()


def node_hash(left: str, right: str) -> str:
    return hashlib.sha256(b"\x01" + bytes.fromhex(left) + bytes.fromhex(right)).hexdigest()


def merkle_root(leaves: list[str]) -> str:
    if not leaves:
        return hashlib.sha256(b"").hexdigest()
    level = list(leaves)
    while len(level) > 1:
        nxt: list[str] = []
        for i in range(0, len(level), 2):
            left = level[i]
            right = level[i + 1] if i + 1 < len(level) else None
            nxt.append(node_hash(left, right) if right else left)
        level = nxt
    return level[0]


def inclusion_proof(leaves: list[str], leaf_index: int) -> dict:
    if leaf_index < 0 or leaf_index >= len(leaves):
        raise ValueError("leaf")
    siblings: list[str] = []
    index = leaf_index
    level = list(leaves)
    while len(level) > 1:
        sibling = index ^ 1
        if sibling < len(level):
            siblings.append(level[sibling])
        nxt: list[str] = []
        for i in range(0, len(level), 2):
            left = level[i]
            right = level[i + 1] if i + 1 < len(level) else None
            nxt.append(node_hash(left, right) if right else left)
        index //= 2
        level = nxt
    return {"leafIndex": leaf_index, "treeSize": len(leaves), "siblings": siblings}


def verify_inclusion(leaf: str, proof: dict, root_hash: str) -> bool:
    hash_ = leaf
    index = int(proof["leafIndex"])
    size = int(proof["treeSize"])
    siblings = list(proof["siblings"])
    cursor = 0
    while size > 1:
        sibling = index ^ 1
        if sibling < size:
            if cursor >= len(siblings):
                return False
            sibling_hash = siblings[cursor]
            hash_ = node_hash(hash_, sibling_hash) if index % 2 == 0 else node_hash(sibling_hash, hash_)
            cursor += 1
        index //= 2
        size = (size + 1) // 2
    return cursor == len(siblings) and hash_ == root_hash


def consistency_proof(leaves: list[str], first_size: int) -> dict:
    if first_size < 0 or first_size > len(leaves):
        raise ValueError("size")
    return {"firstSize": first_size, "secondSize": len(leaves), "hashes": _subproof(leaves, first_size, True)}


def verify_consistency(first_root: str, second_root: str, proof: dict) -> bool:
    first_size = int(proof["firstSize"])
    second_size = int(proof["secondSize"])
    hashes = list(proof["hashes"])
    if first_size == 0:
        return second_size >= 0 and len(hashes) == 0
    if first_size == second_size:
        return first_root == second_root and len(hashes) == 0
    if first_size > second_size:
        return False
    fn = first_size - 1
    sn = second_size - 1
    while fn % 2 == 1:
        fn //= 2
        sn //= 2
    if fn == 0:
        fr = first_root
        sr = first_root
    else:
        if not hashes:
            return False
        fr = hashes.pop(0)
        sr = fr
    for hash_ in hashes:
        if sn == 0:
            return False
        if fn % 2 == 1 or fn == sn:
            fr = node_hash(hash_, fr)
            sr = node_hash(hash_, sr)
            while fn != 0 and fn % 2 == 0:
                fn //= 2
                sn //= 2
        else:
            sr = node_hash(sr, hash_)
        fn //= 2
        sn //= 2
    return sn == 0 and fr == first_root and sr == second_root


def _subproof(leaves: list[str], m: int, known: bool) -> list[str]:
    n = len(leaves)
    if m == n:
        return [] if known else [merkle_root(leaves)]
    k = _largest_power_of_two_less_than(n)
    if m <= k:
        return _subproof(leaves[:k], m, known) + [merkle_root(leaves[k:])]
    return _subproof(leaves[k:], m - k, False) + [merkle_root(leaves[:k])]


def _largest_power_of_two_less_than(n: int) -> int:
    k = 1
    while k * 2 < n:
        k *= 2
    return k
