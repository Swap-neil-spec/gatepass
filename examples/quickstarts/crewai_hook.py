"""CrewAI pre-tool hook shape.

Checked against https://docs.crewai.com/edge/en/learn/tool-hooks on 9 Nov 2026.
This file is syntax-only here. CrewAI is not installed, and this hook is not executed.

Task(human_input=True) reviews the final answer. It does not gate the tool.
"""

from __future__ import annotations


def unchanged(before: dict[str, object], after: dict[str, object]) -> bool:
    """True when the arguments the person saw are still the arguments to run."""
    return before == after


def decision_for(response: str, before: dict[str, object], after: dict[str, object]) -> str:
    if response.lower() != "yes":
        return "deny"
    if not unchanged(before, after):
        return "args_mismatch"
    return "approve"
