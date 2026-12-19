import json
import os
import unittest

from gatepass.merkle import verify_consistency, verify_inclusion

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
VECTORS = os.path.join(ROOT, "spec", "vectors", "merkle.json")


class MerkleTests(unittest.TestCase):
    def test_shared_proof_vectors(self) -> None:
        with open(VECTORS, encoding="utf-8") as handle:
            vectors = json.load(handle)
        self.assertTrue(verify_inclusion(vectors["leaves"][2], vectors["inclusion"], vectors["root"]))
        self.assertTrue(verify_consistency(vectors["firstRoot"], vectors["root"], vectors["consistency"]))
