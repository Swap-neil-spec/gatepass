"""RFC 8785 JSON Canonicalization Scheme.

Numbers use ECMAScript JSON.stringify. Object keys sort by UTF-16 code units.
Lone surrogates, non-finite numbers, and banned prototype keys are rejected.
"""

from __future__ import annotations

import math
from typing import Any

MAX_DEPTH = 64
BANNED_KEYS = {"__proto__", "prototype", "constructor"}


def jcs(value: Any) -> str:
    return _serialize(_order(value, 0))


def args_hash(args: dict[str, Any]) -> str:
    import hashlib

    digest = hashlib.sha256(jcs(args).encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def action_hash(*, firm_id: str, agent_id: str, permit_id: str, tool: str, args: dict[str, Any]) -> str:
    import hashlib

    preimage = {
        "v": 1,
        "firmId": firm_id,
        "agentId": agent_id,
        "permitId": permit_id,
        "tool": tool,
        "args": args,
    }
    digest = hashlib.sha256(jcs(preimage).encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def _order(value: Any, depth: int) -> Any:
    if depth > MAX_DEPTH:
        raise ValueError("too_deep")
    if value is None:
        return None
    if isinstance(value, str):
        _reject_lone_surrogates(value)
        return value
    if isinstance(value, bool):
        return value
    if isinstance(value, int) and not isinstance(value, bool):
        as_float = float(value)
        if not math.isfinite(as_float):
            raise ValueError("non_finite")
        return as_float
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("non_finite")
        return value
    if isinstance(value, list):
        return [_order(item, depth + 1) for item in value]
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for key in sorted(value.keys(), key=_utf16_key):
            if not isinstance(key, str):
                raise ValueError("unsupported_type")
            _reject_lone_surrogates(key)
            if key in BANNED_KEYS:
                raise ValueError("bad_key")
            child = value[key]
            if child is None and key not in value:
                continue
            out[key] = _order(child, depth + 1)
        return out
    raise ValueError("unsupported_type")


def _serialize(value: Any) -> str:
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, str):
        return _serialize_string(value)
    if isinstance(value, float):
        return _es_number(value)
    if isinstance(value, list):
        return "[" + ",".join(_serialize(item) for item in value) + "]"
    if isinstance(value, dict):
        parts = [f"{_serialize_string(key)}:{_serialize(value[key])}" for key in value]
        return "{" + ",".join(parts) + "}"
    raise ValueError("unsupported_type")


def _serialize_string(value: str) -> str:
    out = ['"']
    for char in value:
        code = ord(char)
        if char == '"':
            out.append('\\"')
        elif char == "\\":
            out.append("\\\\")
        elif char == "\b":
            out.append("\\b")
        elif char == "\f":
            out.append("\\f")
        elif char == "\n":
            out.append("\\n")
        elif char == "\r":
            out.append("\\r")
        elif char == "\t":
            out.append("\\t")
        elif code < 0x20:
            out.append(f"\\u{code:04x}")
        else:
            out.append(char)
    out.append('"')
    return "".join(out)


def _es_number(value: float) -> str:
    if value == 0.0:
        return "0"
    sign = "-" if value < 0 else ""
    value = abs(value)
    digits, n = _shortest_digits(value)
    k = len(digits)
    if k <= n <= 21:
        return sign + digits + ("0" * (n - k))
    if 0 < n <= 21:
        return sign + digits[:n] + "." + digits[n:]
    if -6 < n <= 0:
        return sign + "0." + ("0" * (-n)) + digits
    exponent = n - 1
    exp_sign = "+" if exponent >= 0 else "-"
    exp_digits = str(abs(exponent))
    if k == 1:
        return f"{sign}{digits}e{exp_sign}{exp_digits}"
    return f"{sign}{digits[0]}.{digits[1:]}e{exp_sign}{exp_digits}"


def _shortest_digits(value: float) -> tuple[str, int]:
    """Return (digit string s, n) matching ECMAScript Number::toString."""
    text = repr(value)
    if "e" in text:
        mantissa, exp_text = text.split("e")
        exponent = int(exp_text)
    else:
        mantissa, exponent = text, 0
    if mantissa.startswith("-"):
        mantissa = mantissa[1:]
    if "." in mantissa:
        whole, frac = mantissa.split(".")
        raw = whole + frac
        point = len(whole)
    else:
        raw = mantissa
        point = len(mantissa)
    stripped = raw.lstrip("0")
    if not stripped:
        return "0", 1
    leading = len(raw) - len(stripped)
    digits = stripped.rstrip("0") or "0"
    # n is the position of the decimal point relative to the first significant digit,
    # matching ES: value = s * 10^(n-k)
    n = point + exponent - leading
    return digits, n


def _utf16_key(key: str) -> bytes:
    return key.encode("utf-16-be")


def _reject_lone_surrogates(value: str) -> None:
    i = 0
    while i < len(value):
        code = ord(value[i])
        if 0xD800 <= code <= 0xDBFF:
            if i + 1 >= len(value):
                raise ValueError("lone_surrogate")
            nxt = ord(value[i + 1])
            if not (0xDC00 <= nxt <= 0xDFFF):
                raise ValueError("lone_surrogate")
            i += 2
            continue
        if 0xDC00 <= code <= 0xDFFF:
            raise ValueError("lone_surrogate")
        i += 1
