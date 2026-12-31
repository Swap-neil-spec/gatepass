"""Strict JSON parse. Duplicate object keys are refused."""

from __future__ import annotations

import json
from typing import Any


class DuplicateKeyError(ValueError):
    pass


def parse_json_strict(text: str) -> Any:
    def pairs(items: list[tuple[str, Any]]) -> dict[str, Any]:
        out: dict[str, Any] = {}
        for key, value in items:
            if key in out:
                raise DuplicateKeyError("duplicate_key")
            out[key] = value
        return out

    try:
        return json.loads(text, object_pairs_hook=pairs)
    except DuplicateKeyError:
        raise
    except json.JSONDecodeError as error:
        raise ValueError("json") from error
