"""Atomic JSON persistence for Drone Lab experiments and results."""

from __future__ import annotations

import json
import os
import tempfile
import threading
from pathlib import Path
from typing import Any, Optional

_PROJECT_ROOT = Path(__file__).resolve().parents[4]
DEFAULT_EXPERIMENTS_PATH = _PROJECT_ROOT / "experiments" / "drone_experiments.json"
MAX_STORED_EXPERIMENTS = 200


class DroneExperimentStore:
    """Thread-safe, atomic JSON store for Drone Lab experiments."""

    def __init__(self, path: Optional[Path] = None) -> None:
        self.path = Path(path or DEFAULT_EXPERIMENTS_PATH)
        self._lock = threading.RLock()

    def _read_raw(self) -> list[dict[str, Any]]:
        if not self.path.exists():
            return []
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return []
        if not isinstance(payload, list):
            return []
        return [item for item in payload if isinstance(item, dict) and item.get("experimentId")]

    def _write_raw(self, records: list[dict[str, Any]]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        trimmed = records[-MAX_STORED_EXPERIMENTS:]
        fd, temp_path = tempfile.mkstemp(
            prefix=f"{self.path.name}.",
            suffix=".tmp",
            dir=self.path.parent,
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(trimmed, handle, indent=2)
                handle.write("\n")
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temp_path, self.path)
        finally:
            if os.path.exists(temp_path):
                try:
                    os.unlink(temp_path)
                except OSError:
                    pass

    def reconcile_interrupted(self, timestamp_iso: str) -> int:
        """Mark any stale in-flight experiments from an earlier process as failed."""
        with self._lock:
            records = self._read_raw()
            changed = 0
            for rec in records:
                if rec.get("status") in ("queued", "initializing", "running", "paused"):
                    rec["status"] = "failed"
                    rec["error"] = (
                        rec.get("error")
                        or "Interrupted by backend restart before completion. "
                        + (
                            "A saved checkpoint is available to continue training."
                            if rec.get("checkpointRef")
                            else "Re-run the experiment to obtain complete results."
                        )
                    )
                    rec["completedAt"] = rec.get("completedAt") or timestamp_iso
                    rec["updatedAt"] = timestamp_iso
                    changed += 1
            if changed:
                self._write_raw(records)
            return changed

    def list(self, *, track: Optional[str] = None, status: Optional[str] = None) -> list[dict[str, Any]]:
        with self._lock:
            records = list(reversed(self._read_raw()))
        if track:
            records = [r for r in records if r.get("track") == track]
        if status:
            records = [r for r in records if r.get("status") == status]
        return records

    def get(self, experiment_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            return next(
                (dict(item) for item in self._read_raw() if item.get("experimentId") == experiment_id),
                None,
            )

    def save(self, record: dict[str, Any]) -> dict[str, Any]:
        exp_id = record.get("experimentId")
        if not exp_id:
            raise ValueError("Experiment record must contain 'experimentId'")
        with self._lock:
            records = [item for item in self._read_raw() if item.get("experimentId") != exp_id]
            records.append(record)
            self._write_raw(records)
            return dict(record)

    def update(self, experiment_id: str, patch: dict[str, Any]) -> Optional[dict[str, Any]]:
        """Atomically patch an existing experiment record under lock."""
        with self._lock:
            records = self._read_raw()
            target_idx = next(
                (idx for idx, item in enumerate(records) if item.get("experimentId") == experiment_id),
                None,
            )
            if target_idx is None:
                return None
            updated = dict(records[target_idx])
            updated.update(patch)
            records[target_idx] = updated
            self._write_raw(records)
            return dict(updated)

    def delete(self, experiment_id: str) -> bool:
        with self._lock:
            records = self._read_raw()
            kept = [item for item in records if item.get("experimentId") != experiment_id]
            if len(kept) == len(records):
                return False
            self._write_raw(kept)
            return True
