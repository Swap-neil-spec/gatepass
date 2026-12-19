"""Exact-action receipt check used by the Python adapters."""

from __future__ import annotations

import hashlib
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from gatepass.jcs import action_hash, args_hash, jcs

RECEIPT_META = "com.usegatepass/receipt"


class ExactGate:
    def __init__(self) -> None:
        self.spent: set[str] = set()
        self.calls = 0

    def check(self, tool: str, args: dict[str, Any], receipt: Any) -> dict[str, Any]:
        return self._decide(tool, args, receipt, False)

    def run(self, tool: str, args: dict[str, Any], receipt: Any) -> dict[str, Any]:
        return self._decide(tool, args, receipt, True)

    def _decide(self, tool: str, args: dict[str, Any], receipt: Any, spend: bool) -> dict[str, Any]:
        if not isinstance(receipt, dict):
            return {"ok": False, "reason": "receipt_required", "forwarded": False}
        if not _signature_ok(receipt):
            return {"ok": False, "reason": "tampered", "forwarded": False}
        if receipt.get("tool") != tool:
            return {"ok": False, "reason": "tool", "forwarded": False}
        if receipt.get("result") != "recorded" or receipt.get("revokeStatus") != "active":
            return {"ok": False, "reason": "not_approved", "forwarded": False}
        try:
            if args_hash(args) != receipt.get("argsHash"):
                return {"ok": False, "reason": "tampered", "forwarded": False}
            hashed = action_hash(
                firm_id=receipt["firmId"],
                agent_id=receipt["agentId"],
                permit_id=receipt["permitId"],
                tool=receipt["tool"],
                args=args,
            )
            if hashed != receipt.get("actionHash"):
                return {"ok": False, "reason": "tampered", "forwarded": False}
        except Exception:
            return {"ok": False, "reason": "arguments", "forwarded": False}
        payload_hash = receipt.get("payloadHash")
        if not isinstance(payload_hash, str):
            return {"ok": False, "reason": "tampered", "forwarded": False}
        if payload_hash in self.spent:
            return {"ok": False, "reason": "replay", "forwarded": False}
        if not spend:
            return {"ok": True, "reason": "ok", "forwarded": False}
        self.spent.add(payload_hash)
        self.calls += 1
        return {"ok": True, "reason": "ok", "forwarded": True, "output": f"{tool}:{args_hash(args)}"}


def _signature_ok(receipt: dict[str, Any]) -> bool:
    signature = receipt.get("signature")
    public_key = receipt.get("publicKey")
    payload_hash = receipt.get("payloadHash")
    if not isinstance(signature, str) or not isinstance(public_key, str) or not isinstance(payload_hash, str):
        return False
    body = {key: value for key, value in receipt.items() if key not in {"payloadHash", "signature"}}
    try:
        payload = jcs(body)
        if "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest() != payload_hash:
            return False
        Ed25519PublicKey.from_public_bytes(bytes.fromhex(public_key)).verify(bytes.fromhex(signature), payload.encode("utf-8"))
    except (InvalidSignature, ValueError):
        return False
    return True
