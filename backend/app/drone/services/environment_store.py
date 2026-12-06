"""Atomic JSON persistence and validation for Drone Lab environments."""

from __future__ import annotations

import json
import math
import os
import tempfile
import uuid
from datetime import datetime, timezone
from json import JSONDecodeError
from pathlib import Path
from typing import Any

from fastapi import HTTPException

GROUND_TYPES = {"grid-only", "grass", "concrete", "asphalt", "dirt"}
_PROJECT_ROOT = Path(__file__).resolve().parents[4]
_ENVIRONMENTS_PATH = _PROJECT_ROOT / "configs" / "drone" / "environments.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _is_finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _load_json_dict(path: Path, label: str) -> dict[str, dict]:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except FileNotFoundError:
        return {}
    except (JSONDecodeError, OSError) as exc:
        raise HTTPException(status_code=500, detail=f"{label} storage is unreadable: {exc}") from exc
    if not isinstance(data, dict) or not all(isinstance(k, str) and isinstance(v, dict) for k, v in data.items()):
        raise HTTPException(status_code=500, detail=f"{label} storage must contain an object of records")
    return data


def _save_json_dict(path: Path, data: dict[str, dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=path.parent,
            prefix=f"{path.name}.",
            suffix=".tmp",
            delete=False,
        ) as handle:
            temporary_path = handle.name
            json.dump(data, handle, indent=2, sort_keys=True)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary_path, path)
        temporary_path = None
    finally:
        if temporary_path:
            try:
                os.unlink(temporary_path)
            except FileNotFoundError:
                pass


def validate_environment_record(payload: Any, *, fallback_id: str | None = None) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="Environment payload must be an object")

    env_id = payload.get("id") or fallback_id or f"environment_{uuid.uuid4().hex[:10]}"
    if not isinstance(env_id, str) or not env_id.strip():
        raise HTTPException(status_code=400, detail="Environment id must be a non-empty string")
    env_id = env_id.strip()

    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=400, detail="Environment name must be a non-empty string")
    name = name.strip()

    ground = payload.get("ground")
    if not isinstance(ground, dict):
        raise HTTPException(status_code=400, detail="Environment ground must be an object")
    width = ground.get("width")
    depth = ground.get("depth")
    max_alt = ground.get("maxAltitude", 120)
    ground_type = ground.get("type", "grid-only")
    if not _is_finite(width) or width <= 0:
        raise HTTPException(status_code=400, detail="Environment ground.width must be positive")
    if not _is_finite(depth) or depth <= 0:
        raise HTTPException(status_code=400, detail="Environment ground.depth must be positive")
    if not _is_finite(max_alt) or max_alt <= 0:
        raise HTTPException(status_code=400, detail="Environment ground.maxAltitude must be positive")
    if ground_type not in GROUND_TYPES:
        ground_type = "grid-only"

    objects = payload.get("objects")
    if not isinstance(objects, list):
        raise HTTPException(status_code=400, detail="Environment objects must be a list")

    object_ids: set[str] = set()
    normalized_objects: list[dict[str, Any]] = []
    obstacles: list[str] = []
    restricted_zones: list[str] = []
    spawn_points: list[str] = []

    for index, obj in enumerate(objects):
        if not isinstance(obj, dict):
            raise HTTPException(status_code=400, detail=f"Object at index {index} must be an object")
        obj_id = obj.get("id")
        obj_type = obj.get("type")
        if not isinstance(obj_id, str) or not obj_id.strip():
            raise HTTPException(status_code=400, detail=f"Object at index {index} has invalid id")
        if obj_id in object_ids:
            raise HTTPException(status_code=400, detail=f"Duplicate object id '{obj_id}'")
        if not isinstance(obj_type, str) or not obj_type.strip():
            raise HTTPException(status_code=400, detail=f"Object '{obj_id}' has invalid type")
        object_ids.add(obj_id)

        for vec_name in ("position", "rotation", "scale"):
            vec = obj.get(vec_name)
            if vec is not None:
                if not isinstance(vec, dict) or not all(_is_finite(vec.get(axis, 0)) for axis in ("x", "y", "z")):
                    raise HTTPException(status_code=400, detail=f"Object '{obj_id}' has invalid {vec_name}")

        dims = obj.get("dimensions")
        if dims is not None:
            if not isinstance(dims, dict) or not all(_is_finite(dims.get(k, 1)) for k in ("width", "height", "depth")):
                raise HTTPException(status_code=400, detail=f"Object '{obj_id}' has invalid dimensions")

        category = obj.get("category", "structure")
        if category == "obstacle":
            obstacles.append(obj_id)
        elif category == "restricted":
            restricted_zones.append(obj_id)
        elif category == "spawn":
            spawn_points.append(obj_id)

        normalized_objects.append(obj)

    groups = payload.get("groups", [])
    if not isinstance(groups, list):
        raise HTTPException(status_code=400, detail="Environment groups must be a list")
    group_ids: set[str] = set()
    for index, group in enumerate(groups):
        if not isinstance(group, dict):
            raise HTTPException(status_code=400, detail=f"Group at index {index} must be an object")
        gid = group.get("id")
        gname = group.get("name")
        gobjs = group.get("objectIds")
        if not isinstance(gid, str) or not gid.strip() or gid in group_ids or gid in object_ids:
            raise HTTPException(status_code=400, detail=f"Group at index {index} has invalid or duplicate id")
        if not isinstance(gname, str) or not gname.strip():
            raise HTTPException(status_code=400, detail=f"Group '{gid}' has invalid name")
        if not isinstance(gobjs, list) or any(oid not in object_ids for oid in gobjs):
            raise HTTPException(status_code=400, detail=f"Group '{gid}' references missing objects")
        group_ids.add(gid)

    now = _now_iso()
    return {
        "id": env_id,
        "name": name,
        "ground": {
            "width": float(width),
            "depth": float(depth),
            "maxAltitude": float(max_alt),
            "type": ground_type,
        },
        "boundaryVisible": bool(payload.get("boundaryVisible", True)),
        "gridVisible": bool(payload.get("gridVisible", True)),
        "groups": groups,
        "objects": normalized_objects,
        "obstacles": obstacles,
        "restrictedZones": restricted_zones,
        "spawnPoints": spawn_points,
        "createdAt": payload.get("createdAt") or now,
        "updatedAt": now,
    }


def list_environments() -> list[dict[str, Any]]:
    records = _load_json_dict(_ENVIRONMENTS_PATH, "Drone environment")
    return sorted(records.values(), key=lambda item: item.get("name", "").lower())


def get_environment(env_id: str) -> dict[str, Any]:
    records = _load_json_dict(_ENVIRONMENTS_PATH, "Drone environment")
    record = records.get(env_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Drone environment '{env_id}' not found")
    return record


def save_environment(payload: dict[str, Any], *, env_id: str | None = None) -> dict[str, Any]:
    records = _load_json_dict(_ENVIRONMENTS_PATH, "Drone environment")
    record = validate_environment_record(payload, fallback_id=env_id)
    if env_id is not None and env_id not in records:
        raise HTTPException(status_code=404, detail=f"Drone environment '{env_id}' not found")
    existing = records.get(record["id"])
    if existing and existing.get("createdAt"):
        record["createdAt"] = existing["createdAt"]
    records[record["id"]] = record
    _save_json_dict(_ENVIRONMENTS_PATH, records)
    return record


def delete_environment(env_id: str) -> dict[str, str]:
    records = _load_json_dict(_ENVIRONMENTS_PATH, "Drone environment")
    if env_id not in records:
        raise HTTPException(status_code=404, detail=f"Drone environment '{env_id}' not found")
    del records[env_id]
    _save_json_dict(_ENVIRONMENTS_PATH, records)
    return {"message": f"Drone environment '{env_id}' deleted successfully"}
