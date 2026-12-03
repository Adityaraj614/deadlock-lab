"""Server-side validation for user-created Hospitality scenarios."""

from __future__ import annotations

from collections import deque
from typing import Any

from app.hospitality.models import (
    CustomerRequest,
    FacilityType,
    HospitalityObstacle,
    PassingBay,
    ResourceStation,
    ServiceAgent,
    ServiceTarget,
)
from app.hospitality.scenario_loader import load_hospitality_scenarios

MIN_GRID_SIZE = 4
MAX_GRID_SIZE = 30
MAX_RL_AGENTS = 6
MAX_RL_REQUESTS = 12
MAX_RL_STATIONS = 4


def _key(point: dict[str, Any]) -> tuple[int, int]:
    return int(point["x"]), int(point["y"])


def _inside(point: dict[str, Any], width: int, height: int) -> bool:
    return isinstance(point, dict) and type(point.get("x")) is int and type(point.get("y")) is int and 0 <= point["x"] < width and 0 <= point["y"] < height


def _reachable(start: tuple[int, int], goal: tuple[int, int], width: int, height: int, blocked: set[tuple[int, int]]) -> bool:
    if start in blocked or goal in blocked:
        return False
    queue = deque([start])
    visited = {start}
    while queue:
        x, y = queue.popleft()
        if (x, y) == goal:
            return True
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < width and 0 <= ny < height and (nx, ny) not in blocked and (nx, ny) not in visited:
                visited.add((nx, ny))
                queue.append((nx, ny))
    return False


def supported_roles_and_station_kinds() -> tuple[set[str], set[str]]:
    roles: set[str] = set()
    kinds: set[str] = set()
    for raw in load_hospitality_scenarios(config_path=None).values():
        roles.update(str(agent.get("role", "")).strip().lower() for agent in raw.get("agents", []))
        kinds.update(str(station.get("kind", "")).strip().lower() for station in raw.get("stations", []))
    return roles, kinds


def validate_hospitality_scenario(name: str, raw: Any) -> dict[str, Any]:
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 64 or any(char not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for char in name.strip()):
        raise ValueError("Scenario name must contain only letters, numbers, '_' or '-'")
    if not isinstance(raw, dict):
        raise ValueError("Scenario must be an object")
    canonical = load_hospitality_scenarios(config_path=_canonical_path()).keys()
    if name in canonical:
        raise ValueError(f"Scenario '{name}' is canonical and cannot be overwritten")
    width, height = raw.get("grid_width"), raw.get("grid_height")
    if type(width) is not int or not MIN_GRID_SIZE <= width <= MAX_GRID_SIZE or type(height) is not int or not MIN_GRID_SIZE <= height <= MAX_GRID_SIZE:
        raise ValueError(f"Grid dimensions must be integers between {MIN_GRID_SIZE} and {MAX_GRID_SIZE}")
    try:
        facility = FacilityType(raw.get("facility_type"))
    except ValueError as exc:
        raise ValueError("facility_type must be 'restaurant' or 'hotel'") from exc
    arrays = {key: raw.get(key, []) for key in ("obstacles", "passing_bays", "stations", "targets", "agents", "initial_requests")}
    if any(not isinstance(value, list) for value in arrays.values()):
        raise ValueError("obstacles, passing_bays, stations, targets, agents and initial_requests must be lists")
    if not arrays["agents"]:
        raise ValueError("Scenario must contain at least one agent")
    if len(arrays["agents"]) > MAX_RL_AGENTS or len(arrays["initial_requests"]) > MAX_RL_REQUESTS or len(arrays["stations"]) > MAX_RL_STATIONS:
        raise ValueError(f"Scenario exceeds Hospitality RL limits: {MAX_RL_AGENTS} agents, {MAX_RL_REQUESTS} requests, {MAX_RL_STATIONS} stations")
    roles, kinds = supported_roles_and_station_kinds()
    used: dict[tuple[int, int], str] = {}
    obstacles: list[dict[str, Any]] = []
    for item in arrays["obstacles"]:
        point = {"x": item.get("x"), "y": item.get("y")}
        if not _inside(point, width, height): raise ValueError("Obstacle placement is outside the grid or not integral")
        key = _key(point)
        if key in used: raise ValueError(f"Obstacle overlaps {used[key]} at {key}")
        used[key] = "another obstacle"
        obstacles.append(HospitalityObstacle.model_validate(item).model_dump(mode="json"))
    for item in arrays["passing_bays"]:
        if not _inside(item, width, height): raise ValueError("Passing bay placement is invalid")
        if _key(item) in used: raise ValueError(f"Passing bay overlaps an object at {_key(item)}")
        used[_key(item)] = "an obstacle"
        PassingBay.model_validate(item)
    station_ids: set[str] = set()
    stations: list[dict[str, Any]] = []
    for item in arrays["stations"]:
        station = ResourceStation.model_validate(item)
        if station.id in station_ids: raise ValueError(f"Duplicate station id '{station.id}'")
        if station.kind.strip().lower() not in kinds: raise ValueError(f"Unsupported station kind '{station.kind}'")
        if not _inside(item, width, height): raise ValueError(f"Station '{station.id}' is outside the grid")
        if _key(item) in used: raise ValueError(f"Station '{station.id}' overlaps another object")
        station_ids.add(station.id); used[_key(item)] = f"station '{station.id}'"; stations.append(station.model_dump(mode="json"))
    target_ids: set[str] = set()
    targets: list[dict[str, Any]] = []
    for item in arrays["targets"]:
        target = ServiceTarget.model_validate(item)
        if target.id in target_ids: raise ValueError(f"Duplicate target id '{target.id}'")
        if not _inside(item, width, height): raise ValueError(f"Target '{target.id}' is outside the grid")
        if _key(item) in used: raise ValueError(f"Target '{target.id}' overlaps another object")
        target_ids.add(target.id); used[_key(item)] = f"target '{target.id}'"; targets.append(target.model_dump(mode="json"))
    agent_ids: set[str] = set()
    agents: list[dict[str, Any]] = []
    for item in arrays["agents"]:
        agent = ServiceAgent.model_validate(item)
        if agent.id in agent_ids: raise ValueError(f"Duplicate agent id '{agent.id}'")
        if agent.role.strip().lower() not in roles: raise ValueError(f"Unsupported agent role '{agent.role}'")
        for point_name, point in (("position", {"x": agent.x, "y": agent.y}), ("home", {"x": agent.home_x, "y": agent.home_y})):
            if not _inside(point, width, height) or _key(point) in used: raise ValueError(f"Agent '{agent.id}' {point_name} is invalid or blocked")
        agent_ids.add(agent.id); used[(agent.x, agent.y)] = f"agent '{agent.id}'"; agents.append(agent.model_dump(mode="json"))
    requests: list[dict[str, Any]] = []
    request_ids: set[str] = set()
    for item in arrays["initial_requests"]:
        request = CustomerRequest.model_validate(item)
        if request.id in request_ids: raise ValueError(f"Duplicate request id '{request.id}'")
        if request.station_id not in station_ids: raise ValueError(f"Request '{request.id}' references an unknown station")
        if request.target_id not in target_ids: raise ValueError(f"Request '{request.id}' references an unknown target")
        request_ids.add(request.id); requests.append(request.model_dump(mode="json"))
    blocked = {_key(item) for item in obstacles}
    for agent in agents:
        start = (agent["x"], agent["y"])
        for station in stations:
            if not _reachable(start, (station["x"], station["y"]), width, height, blocked): raise ValueError(f"Agent '{agent['id']}' cannot reach station '{station['id']}'")
    for request in requests:
        station = next(item for item in stations if item["id"] == request["station_id"])
        target = next(item for item in targets if item["id"] == request["target_id"])
        if not _reachable((station["x"], station["y"]), (target["x"], target["y"]), width, height, blocked): raise ValueError(f"Request '{request['id']}' target is unreachable from its station")
    normalized = dict(raw)
    normalized.update({"id": name, "name": str(raw.get("name") or name).strip(), "facility_type": facility.value, "grid_width": width, "grid_height": height, "obstacles": obstacles, "passing_bays": [PassingBay.model_validate(item).model_dump(mode="json") for item in arrays["passing_bays"]], "stations": stations, "targets": targets, "agents": agents, "initial_requests": requests})
    return normalized


def _canonical_path():
    from app.hospitality.scenario_loader import _CONFIG_PATH
    return _CONFIG_PATH
