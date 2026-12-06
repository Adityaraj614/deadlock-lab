"""Atomic JSON persistence and validation for Drone Lab missions."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from app.drone.models.mission import validate_mission_payload
from app.drone.services import environment_store
from app.drone.services.environment_store import _load_json_dict, _now_iso, _save_json_dict

_PROJECT_ROOT = Path(__file__).resolve().parents[4]
_MISSIONS_PATH = _PROJECT_ROOT / "configs" / "drone" / "missions.json"


def _resolve_environment(env_id: str) -> dict[str, Any] | None:
    if not env_id:
        return None
    records = _load_json_dict(environment_store._ENVIRONMENTS_PATH, "Drone environment")
    return records.get(env_id)


def validate_mission(payload: dict[str, Any], *, require_environment: bool = True) -> dict[str, Any]:
    env_id = str(payload.get("environmentId") or "").strip() if isinstance(payload, dict) else ""
    env = _resolve_environment(env_id)
    normalized, errors = validate_mission_payload(
        payload,
        env,
        require_environment=require_environment,
    )
    if errors or normalized is None:
        raise HTTPException(
            status_code=400,
            detail={
                "message": errors[0] if errors else "Invalid mission configuration.",
                "errors": errors,
            },
        )
    return normalized


def list_missions() -> list[dict[str, Any]]:
    records = _load_json_dict(_MISSIONS_PATH, "Drone mission")
    env_records = _load_json_dict(environment_store._ENVIRONMENTS_PATH, "Drone environment")
    enriched: list[dict[str, Any]] = []
    for record in records.values():
        item = dict(record)
        env_id = item.get("environmentId")
        item["environmentMissing"] = env_id not in env_records
        enriched.append(item)
    return sorted(
        enriched,
        key=lambda item: item.get("updatedAt") or item.get("createdAt") or "",
        reverse=True,
    )


def get_mission(mission_id: str) -> dict[str, Any]:
    records = _load_json_dict(_MISSIONS_PATH, "Drone mission")
    record = records.get(mission_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Drone mission '{mission_id}' not found")
    env_records = _load_json_dict(environment_store._ENVIRONMENTS_PATH, "Drone environment")
    result = dict(record)
    result["environmentMissing"] = result.get("environmentId") not in env_records
    return result


def save_mission(payload: dict[str, Any], *, mission_id: str | None = None) -> dict[str, Any]:
    records = _load_json_dict(_MISSIONS_PATH, "Drone mission")
    if mission_id is not None and mission_id not in records:
        raise HTTPException(status_code=404, detail=f"Drone mission '{mission_id}' not found")

    normalized = validate_mission(payload, require_environment=True)
    resolved_id = (
        mission_id
        or normalized.get("id")
        or f"mission_{uuid.uuid4().hex[:10]}"
    )
    existing = records.get(resolved_id)
    now = _now_iso()
    record = {
        **normalized,
        "id": resolved_id,
        "createdAt": existing.get("createdAt") if existing and existing.get("createdAt") else now,
        "updatedAt": now,
    }
    if existing and "lastResult" in existing and "lastResult" not in record:
        record["lastResult"] = existing["lastResult"]

    records[resolved_id] = record
    _save_json_dict(_MISSIONS_PATH, records)
    return {**record, "environmentMissing": False}


def save_mission_result(mission_id: str, result: dict[str, Any]) -> dict[str, Any] | None:
    records = _load_json_dict(_MISSIONS_PATH, "Drone mission")
    existing = records.get(mission_id)
    if existing is None:
        return None
    updated = {
        **existing,
        "lastResult": result,
        "updatedAt": _now_iso(),
    }
    records[mission_id] = updated
    _save_json_dict(_MISSIONS_PATH, records)
    return updated


def delete_mission(mission_id: str) -> dict[str, str]:
    records = _load_json_dict(_MISSIONS_PATH, "Drone mission")
    if mission_id not in records:
        raise HTTPException(status_code=404, detail=f"Drone mission '{mission_id}' not found")
    del records[mission_id]
    _save_json_dict(_MISSIONS_PATH, records)
    return {"message": f"Drone mission '{mission_id}' deleted successfully"}
