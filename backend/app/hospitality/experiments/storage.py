"""Atomic JSON persistence for Hospitality experiment history."""

from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Any, Optional


class HospitalityExperimentStore:
    def __init__(self, path: Path) -> None:
        self.path = Path(path)

    def _read(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            return []
        try:
            value = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return []
        return value if isinstance(value, list) else []

    def list(self) -> list[dict[str, Any]]:
        return list(reversed(self._read()))

    def get(self, experiment_id: str) -> Optional[dict[str, Any]]:
        return next((item for item in self._read() if item.get("experiment_id") == experiment_id), None)

    def save(self, record: dict[str, Any]) -> dict[str, Any]:
        records = [item for item in self._read() if item.get("experiment_id") != record.get("experiment_id")]
        records.append(record)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_path = tempfile.mkstemp(prefix=f"{self.path.name}.", suffix=".tmp", dir=self.path.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(records[-100:], handle, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp_path, self.path)
        finally:
            if os.path.exists(temp_path):
                os.unlink(temp_path)
        return record

    def delete(self, experiment_id: str) -> bool:
        records = self._read()
        kept = [item for item in records if item.get("experiment_id") != experiment_id]
        if len(kept) == len(records):
            return False
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd, temp_path = tempfile.mkstemp(prefix=f"{self.path.name}.", suffix=".tmp", dir=self.path.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(kept, handle, indent=2)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp_path, self.path)
        finally:
            if os.path.exists(temp_path):
                os.unlink(temp_path)
        return True
