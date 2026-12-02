"""Small persistent store for RL evaluation and benchmark results."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import tempfile
import threading
from typing import Any
import uuid


DEFAULT_RESULTS_PATH = Path(__file__).resolve().parents[3] / "experiments" / "rl_results.json"
_LOCK = threading.Lock()


def _read_results(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return []
    return raw if isinstance(raw, list) else []


def save_result(result_type: str, result: dict[str, Any], path: Path = DEFAULT_RESULTS_PATH) -> dict[str, Any]:
    """Persist one completed RL result and return it with stable history metadata."""
    record = dict(result)
    record["result_id"] = str(uuid.uuid4())
    record["result_type"] = result_type
    record["saved_at"] = datetime.now(timezone.utc).isoformat()
    path.parent.mkdir(parents=True, exist_ok=True)
    with _LOCK:
        records = _read_results(path)
        records.append(record)
        fd, temp_name = tempfile.mkstemp(prefix=f"{path.name}.", suffix=".tmp", dir=path.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(records[-100:], handle, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp_name, path)
        finally:
            if os.path.exists(temp_name):
                os.unlink(temp_name)
    return record


def list_results(path: Path = DEFAULT_RESULTS_PATH) -> list[dict[str, Any]]:
    """Return persisted results, newest first."""
    with _LOCK:
        return list(reversed(_read_results(path)))
