"""
File-based prompt store for the four SmartFair AI agents.

Prompts are persisted to backend/data/prompts.json so they survive restarts
and can be edited at runtime through the management API.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, Optional

_DATA_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "data")
)
_PROMPTS_FILE = os.path.join(_DATA_DIR, "prompts.json")

# Default prompts sourced from agent_prompts.py so there is a single source
# of truth.  New installations get these written on first boot.
from .agent_prompts import AGENT_PROMPTS  # noqa: E402

_DEFAULTS: Dict[str, str] = dict(AGENT_PROMPTS)
_KEYS = list(_DEFAULTS.keys())


def _ensure_dir() -> None:
    os.makedirs(_DATA_DIR, exist_ok=True)


def _load() -> Dict[str, str]:
    if not os.path.exists(_PROMPTS_FILE):
        return dict(_DEFAULTS)
    try:
        with open(_PROMPTS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            return dict(_DEFAULTS)
        return {**_DEFAULTS, **data}
    except (json.JSONDecodeError, OSError):
        return dict(_DEFAULTS)


def _save(prompts: Dict[str, str]) -> None:
    _ensure_dir()
    tmp = _PROMPTS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(prompts, f, ensure_ascii=False, indent=2)
    os.replace(tmp, _PROMPTS_FILE)


def get(agent_key: str) -> str:
    """Return the current prompt for one agent, or the default if unset."""
    return _load().get(agent_key) or _DEFAULTS.get(agent_key) or ""


def get_all() -> Dict[str, str]:
    """Return all four prompts as a dict keyed by agent_key."""
    return _load()


def set(agent_key: str, prompt: str) -> None:
    """Update the prompt for one agent (persists immediately)."""
    prompts = _load()
    prompts[agent_key] = prompt
    _save(prompts)


def set_all(prompts: Dict[str, str]) -> None:
    """Bulk-replace prompts (persists immediately). Unknown keys are ignored."""
    current = _load()
    for key, value in prompts.items():
        if key in _DEFAULTS:
            current[key] = value
    _save(current)


def reset(agent_key: Optional[str] = None) -> None:
    """Reset one agent's prompt (or all) to the built-in default."""
    if agent_key:
        prompts = _load()
        prompts[agent_key] = _DEFAULTS[agent_key]
        _save(prompts)
    else:
        _save(dict(_DEFAULTS))
