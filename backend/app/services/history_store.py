"""
File-based history store for generated layout plans.

Records are persisted to backend/data/history.json so they survive restarts.
Floor-plan images are downscaled before storage to keep the file small, and the
store keeps only the most recent MAX_RECORDS entries.
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import time
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

_DATA_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "data")
)
_HISTORY_FILE = os.path.join(_DATA_DIR, "history.json")
MAX_RECORDS = 30
_MAX_IMAGE_DIM = 1000


def _ensure_dir() -> None:
    os.makedirs(_DATA_DIR, exist_ok=True)


def _load() -> List[Dict[str, Any]]:
    if not os.path.exists(_HISTORY_FILE):
        return []
    try:
        with open(_HISTORY_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError):
        return []


def _save(records: List[Dict[str, Any]]) -> None:
    _ensure_dir()
    tmp = _HISTORY_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(records, f, ensure_ascii=False)
    os.replace(tmp, _HISTORY_FILE)


def _downscale_image(data_url: Optional[str]) -> Optional[str]:
    """Downscale a base64 data-URL image to keep the store small. Best-effort."""
    if not data_url or not data_url.startswith("data:"):
        return data_url
    m = re.match(r"data:(?P<mime>[^;]+);base64,(?P<data>.+)", data_url, re.DOTALL)
    if not m:
        return data_url
    try:
        from PIL import Image

        raw = base64.b64decode(m.group("data"))
        img = Image.open(io.BytesIO(raw))
        img.thumbnail((_MAX_IMAGE_DIM, _MAX_IMAGE_DIM))
        if img.mode in ("RGBA", "P"):
            img = img.convert("RGB")
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=80)
        b64 = base64.b64encode(out.getvalue()).decode("utf-8")
        return f"data:image/jpeg;base64,{b64}"
    except Exception:
        return data_url


def _auto_title(record: Dict[str, Any]) -> str:
    n = len(record.get("teams", []) or [])
    return f"布局方案 · {datetime.now().strftime('%m-%d %H:%M')} · {n} 支队伍"


def add(record_input: Dict[str, Any]) -> Dict[str, Any]:
    records = _load()
    record = {
        "id": uuid.uuid4().hex[:12],
        "created_at": time.time(),
        "created_at_str": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "title": record_input.get("title") or _auto_title(record_input),
        "teams": record_input.get("teams", []) or [],
        "rules": record_input.get("rules", []) or [],
        "layout": record_input.get("layout", {}) or {},
        "image_base64": _downscale_image(record_input.get("image_base64")),
    }
    records.insert(0, record)
    if len(records) > MAX_RECORDS:
        records = records[:MAX_RECORDS]
    _save(records)
    return record


def list_all() -> List[Dict[str, Any]]:
    return _load()


def get(record_id: str) -> Optional[Dict[str, Any]]:
    for r in _load():
        if r.get("id") == record_id:
            return r
    return None


def delete(record_id: str) -> bool:
    records = _load()
    new_records = [r for r in records if r.get("id") != record_id]
    if len(new_records) != len(records):
        _save(new_records)
        return True
    return False


def clear() -> None:
    _save([])
