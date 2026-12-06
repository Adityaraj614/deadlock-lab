"""Pydantic schemas and validation logic for Drone Lab Search & Rescue missions."""

from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, Field

ALLOWED_MISSION_TYPES = ("Search & Rescue",)
ALLOWED_ROLES = (
    "Search Lead",
    "Search Support",
    "Relay / Mapping",
    "Backup",
)
ROLE_ALIASES = {
    "search lead": "Search Lead",
    "search support": "Search Support",
    "relay / mapping": "Relay / Mapping",
    "relay/mapping": "Relay / Mapping",
    "backup": "Backup",
    "medical payload": "Backup",
}
DRONE_STATES = ("idle", "moving", "searching", "returning", "completed", "failed")


def normalize_role(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    cleaned = value.strip()
    if cleaned in ALLOWED_ROLES:
        return cleaned
    return ROLE_ALIASES.get(cleaned.lower(), "")


class Vector3(BaseModel):
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0


class MissionDroneConfig(BaseModel):
    id: str
    role: str = "Search Support"
    startPosition: Vector3 = Field(default_factory=Vector3)
    status: str = "idle"


class SearchZoneConfig(BaseModel):
    id: str
    name: str
    position: Vector3 = Field(default_factory=Vector3)
    width: float = 18.0
    depth: float = 14.0
    priority: int = 3
    assignedDroneId: str = ""
    enabled: bool = True


class MissionSettings(BaseModel):
    flightAltitude: float = 10.0
    cruiseSpeed: float = 6.0
    searchSpeed: float = 3.5
    minSeparation: float = 3.0
    seed: int = 42
    targetCount: int = 2
    returnHomeOnComplete: bool = True


class EnvironmentMetadata(BaseModel):
    id: str
    name: str
    ground: dict[str, Any] = Field(default_factory=dict)
    objectCount: int = 0
    updatedAt: str | None = None


class MissionResultSummary(BaseModel):
    missionId: str
    missionName: str
    status: Literal["completed", "failed"]
    executionTime: float
    totalDrones: int
    completedDrones: int
    totalZones: int
    completedZones: int
    targetsDetected: int
    totalTargets: int
    overallCoverage: float
    dronePerformance: list[dict[str, Any]] = Field(default_factory=list)
    completedAt: str


def _is_finite(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def validate_mission_payload(
    payload: Any,
    environment: dict[str, Any] | None = None,
    *,
    require_environment: bool = True,
) -> tuple[dict[str, Any] | None, list[str]]:
    """Validate and normalize a mission configuration payload.

    Returns ``(normalized_dict, errors)``. When ``errors`` is non-empty,
    ``normalized_dict`` may be ``None``.
    """
    errors: list[str] = []
    if not isinstance(payload, dict):
        return None, ["Mission payload must be a JSON object."]

    name = str(payload.get("name") or "").strip()
    if not name:
        errors.append("Mission name is required.")
    elif len(name) > 100:
        errors.append("Mission name must be 100 characters or fewer.")

    mission_type = str(payload.get("type") or "Search & Rescue").strip()
    if mission_type not in ALLOWED_MISSION_TYPES:
        errors.append(
            f"Unsupported mission type '{mission_type}'. Supported types: {', '.join(ALLOWED_MISSION_TYPES)}."
        )

    description = str(payload.get("description") or "").strip()
    if len(description) > 500:
        errors.append("Mission description must be 500 characters or fewer.")

    objective = str(payload.get("objective") or "").strip()
    if not objective:
        errors.append("Search objective is required.")
    elif len(objective) > 200:
        errors.append("Search objective must be 200 characters or fewer.")

    env_id = str(payload.get("environmentId") or "").strip()
    if not env_id:
        errors.append("An environment must be selected.")
    elif require_environment and environment is None:
        errors.append(f"Selected environment '{env_id}' does not exist in saved environments.")

    ground = (environment or payload.get("environmentMeta") or {}).get("ground") or {
        "width": 100.0,
        "depth": 100.0,
        "maxAltitude": 120.0,
    }
    ground_w = float(ground.get("width", 100.0))
    ground_d = float(ground.get("depth", 100.0))
    max_alt = float(ground.get("maxAltitude", 120.0))
    half_w = ground_w / 2.0
    half_d = ground_d / 2.0

    # Settings validation
    raw_settings = payload.get("settings") if isinstance(payload.get("settings"), dict) else {}
    flight_alt = raw_settings.get("flightAltitude", 10.0)
    cruise_speed = raw_settings.get("cruiseSpeed", 6.0)
    search_speed = raw_settings.get("searchSpeed", 3.5)
    min_sep = raw_settings.get("minSeparation", 3.0)
    seed = raw_settings.get("seed", 42)
    target_count = raw_settings.get("targetCount", 2)
    return_home = bool(raw_settings.get("returnHomeOnComplete", True))

    if not _is_finite(flight_alt) or flight_alt < 2.0 or flight_alt > max_alt:
        errors.append(f"Flight altitude must be between 2 m and {max_alt:g} m.")
        flight_alt = min(max(2.0, float(flight_alt) if _is_finite(flight_alt) else 10.0), max_alt)
    if not _is_finite(cruise_speed) or cruise_speed <= 0 or cruise_speed > 40:
        errors.append("Cruise speed must be between 0.1 and 40 m/s.")
        cruise_speed = 6.0
    if not _is_finite(search_speed) or search_speed <= 0 or search_speed > 25:
        errors.append("Search speed must be between 0.1 and 25 m/s.")
        search_speed = 3.5
    if not _is_finite(min_sep) or min_sep < 1.0 or min_sep > 25:
        errors.append("Minimum drone separation must be between 1 and 25 m.")
        min_sep = 3.0
    if not isinstance(seed, int) or isinstance(seed, bool) or seed < 0:
        errors.append("Simulation seed must be a non-negative integer.")
        seed = 42
    if not isinstance(target_count, int) or isinstance(target_count, bool) or target_count < 1 or target_count > 10:
        errors.append("Target count must be an integer between 1 and 10.")
        target_count = 2

    # Fleet validation
    raw_drones = payload.get("drones")
    normalized_drones: list[dict[str, Any]] = []
    drone_ids: set[str] = set()
    if not isinstance(raw_drones, list):
        errors.append("Fleet configuration (drones) must be a list.")
    else:
        if len(raw_drones) < 3 or len(raw_drones) > 5:
            errors.append(f"Fleet must have between 3 and 5 drones (currently {len(raw_drones)}).")
        for idx, drone in enumerate(raw_drones):
            if not isinstance(drone, dict):
                errors.append(f"Drone #{idx + 1} must be an object.")
                continue
            did = str(drone.get("id") or "").strip()
            if not did:
                errors.append(f"Drone #{idx + 1} ID cannot be empty.")
            elif did in drone_ids:
                errors.append(f"Duplicate drone ID '{did}'. Drone IDs must be unique.")
            else:
                drone_ids.add(did)

            role = normalize_role(drone.get("role"))
            if not role:
                errors.append(f"Drone '{did or idx + 1}' has invalid role '{drone.get('role')}'.")
                role = "Search Support"

            pos = drone.get("startPosition") or {}
            if not isinstance(pos, dict) or not all(_is_finite(pos.get(a, 0.0)) for a in ("x", "y", "z")):
                errors.append(f"Drone '{did or idx + 1}' has an invalid starting position.")
                px, py, pz = 0.0, float(flight_alt), 0.0
            else:
                px = float(pos.get("x", 0.0))
                py = float(pos.get("y", flight_alt))
                pz = float(pos.get("z", 0.0))
                if abs(px) > half_w or abs(pz) > half_d:
                    errors.append(
                        f"Drone '{did or idx + 1}' start position ({px:g}, {pz:g}) is outside ground bounds (±{half_w:g}, ±{half_d:g})."
                    )
                if py < 0 or py > max_alt:
                    errors.append(
                        f"Drone '{did or idx + 1}' start altitude ({py:g} m) must be between 0 and {max_alt:g} m."
                    )

            normalized_drones.append(
                {
                    "id": did or f"DR-{idx + 1:02d}",
                    "role": role,
                    "startPosition": {"x": round(px, 2), "y": round(py, 2), "z": round(pz, 2)},
                    "status": "idle",
                }
            )

    # Search zones validation
    raw_zones = payload.get("zones")
    normalized_zones: list[dict[str, Any]] = []
    zone_ids: set[str] = set()
    enabled_count = 0
    if not isinstance(raw_zones, list) or len(raw_zones) == 0:
        errors.append("At least one search zone is required.")
    else:
        for idx, zone in enumerate(raw_zones):
            if not isinstance(zone, dict):
                errors.append(f"Search zone #{idx + 1} must be an object.")
                continue
            zid = str(zone.get("id") or "").strip()
            if not zid:
                errors.append(f"Search zone #{idx + 1} ID cannot be empty.")
            elif zid in zone_ids:
                errors.append(f"Duplicate search zone ID '{zid}'.")
            else:
                zone_ids.add(zid)

            zname = str(zone.get("name") or "").strip()
            if not zname:
                errors.append(f"Search zone #{idx + 1} name cannot be empty.")

            zw = zone.get("width", 18.0)
            zd = zone.get("depth", 14.0)
            if not _is_finite(zw) or zw < 2.0 or zw > ground_w:
                errors.append(f"Zone '{zname or zid}' width must be between 2 m and {ground_w:g} m.")
                zw = 18.0
            if not _is_finite(zd) or zd < 2.0 or zd > ground_d:
                errors.append(f"Zone '{zname or zid}' depth must be between 2 m and {ground_d:g} m.")
                zd = 14.0

            zpos = zone.get("position") or {}
            if not isinstance(zpos, dict) or not all(_is_finite(zpos.get(a, 0.0)) for a in ("x", "y", "z")):
                errors.append(f"Zone '{zname or zid}' has an invalid position.")
                zx, zy, zz = 0.0, 0.0, 0.0
            else:
                zx = float(zpos.get("x", 0.0))
                zy = float(zpos.get("y", 0.0))
                zz = float(zpos.get("z", 0.0))
                if abs(zx) > half_w or abs(zz) > half_d:
                    errors.append(
                        f"Zone '{zname or zid}' center ({zx:g}, {zz:g}) is outside ground bounds (±{half_w:g}, ±{half_d:g})."
                    )

            priority = zone.get("priority", 3)
            if not isinstance(priority, int) or isinstance(priority, bool) or priority < 1 or priority > 5:
                errors.append(f"Zone '{zname or zid}' priority must be an integer between 1 and 5.")
                priority = 3

            enabled = bool(zone.get("enabled", True))
            if enabled:
                enabled_count += 1

            assigned = str(zone.get("assignedDroneId") or zone.get("owner") or "").strip()
            if enabled and not assigned:
                errors.append(f"Enabled zone '{zname or zid}' must be assigned to a drone.")
            elif assigned and drone_ids and assigned not in drone_ids:
                errors.append(f"Zone '{zname or zid}' is assigned to unknown drone '{assigned}'.")

            normalized_zones.append(
                {
                    "id": zid or f"zone-{idx + 1}",
                    "name": zname or f"Search Zone {idx + 1}",
                    "position": {"x": round(zx, 2), "y": round(zy, 2), "z": round(zz, 2)},
                    "width": round(float(zw), 2),
                    "depth": round(float(zd), 2),
                    "priority": priority,
                    "assignedDroneId": assigned,
                    "enabled": enabled,
                }
            )

        if len(raw_zones) > 0 and enabled_count == 0:
            errors.append("At least one search zone must be enabled.")

    if errors:
        return None, errors

    env_meta = (
        {
            "id": environment["id"],
            "name": environment["name"],
            "ground": dict(environment["ground"]),
            "objectCount": len(environment.get("objects", [])),
            "updatedAt": environment.get("updatedAt"),
        }
        if environment is not None
        else dict(payload.get("environmentMeta") or {"id": env_id, "name": env_id, "ground": ground, "objectCount": 0})
    )

    normalized: dict[str, Any] = {
        "id": str(payload.get("id") or "").strip(),
        "name": name,
        "type": mission_type,
        "description": description,
        "objective": objective,
        "environmentId": env_id,
        "environmentMeta": env_meta,
        "drones": normalized_drones,
        "zones": normalized_zones,
        "settings": {
            "flightAltitude": round(float(flight_alt), 2),
            "cruiseSpeed": round(float(cruise_speed), 2),
            "searchSpeed": round(float(search_speed), 2),
            "minSeparation": round(float(min_sep), 2),
            "seed": int(seed),
            "targetCount": int(target_count),
            "returnHomeOnComplete": return_home,
        },
    }
    if payload.get("lastResult") is not None:
        normalized["lastResult"] = payload["lastResult"]
    return normalized, []
