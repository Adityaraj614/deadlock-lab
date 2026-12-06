"""FastAPI router for Drone Lab environments and missions."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body

from app.drone.services import environment_store, mission_store
from app.drone.simulation.mission_session import MissionExecutionSession

router = APIRouter(tags=["drone-lab"])
_MISSION_SESSION = MissionExecutionSession()


def get_mission_session() -> MissionExecutionSession:
    """Return the singleton Drone Lab mission execution session."""
    return _MISSION_SESSION


@router.get("/api/drone-environments")
def list_drone_environments() -> dict[str, list[dict[str, Any]]]:
    return {"environments": environment_store.list_environments()}


@router.get("/api/drone-environments/{env_id}")
def get_drone_environment(env_id: str) -> dict[str, Any]:
    return environment_store.get_environment(env_id)


@router.post("/api/drone-environments")
def create_or_save_drone_environment(payload: dict = Body(...)) -> dict[str, Any]:
    return environment_store.save_environment(payload)


@router.put("/api/drone-environments/{env_id}")
def update_drone_environment(env_id: str, payload: dict = Body(...)) -> dict[str, Any]:
    merged = {**payload, "id": env_id}
    return environment_store.save_environment(merged, env_id=env_id)


@router.delete("/api/drone-environments/{env_id}")
def delete_drone_environment(env_id: str) -> dict[str, str]:
    return environment_store.delete_environment(env_id)


# --- Mission Persistence & Validation Endpoints ---


@router.get("/api/drone-missions")
def list_drone_missions() -> dict[str, list[dict[str, Any]]]:
    return {"missions": mission_store.list_missions()}


@router.post("/api/drone-missions")
def create_drone_mission(payload: dict = Body(...)) -> dict[str, Any]:
    return mission_store.save_mission(payload)


@router.post("/api/drone-missions/validate")
def validate_drone_mission(payload: dict = Body(...)) -> dict[str, Any]:
    normalized = mission_store.validate_mission(payload, require_environment=True)
    return {"valid": True, "mission": normalized, "errors": []}


# --- Mission Execution Endpoints ---


@router.post("/api/drone-missions/execution/pause")
def pause_drone_mission() -> dict[str, Any]:
    return _MISSION_SESSION.pause()


@router.post("/api/drone-missions/execution/resume")
def resume_drone_mission() -> dict[str, Any]:
    return _MISSION_SESSION.resume()


@router.post("/api/drone-missions/execution/reset")
def reset_drone_mission(payload: dict | None = Body(default=None)) -> dict[str, Any]:
    mission_id = payload.get("missionId") if isinstance(payload, dict) else None
    return _MISSION_SESSION.reset(mission_id=mission_id)


@router.get("/api/drone-missions/execution/state")
def get_drone_mission_state() -> dict[str, Any]:
    return _MISSION_SESSION.get_state()


@router.get("/api/drone-missions/execution/results")
def get_drone_mission_results() -> dict[str, Any]:
    return _MISSION_SESSION.get_results()


@router.get("/api/drone-missions/{mission_id}")
def get_drone_mission(mission_id: str) -> dict[str, Any]:
    return mission_store.get_mission(mission_id)


@router.put("/api/drone-missions/{mission_id}")
def update_drone_mission(mission_id: str, payload: dict = Body(...)) -> dict[str, Any]:
    merged = {**payload, "id": mission_id}
    return mission_store.save_mission(merged, mission_id=mission_id)


@router.delete("/api/drone-missions/{mission_id}")
def delete_drone_mission(mission_id: str) -> dict[str, str]:
    return mission_store.delete_mission(mission_id)


@router.post("/api/drone-missions/{mission_id}/start")
def start_drone_mission(mission_id: str) -> dict[str, Any]:
    return _MISSION_SESSION.start_mission(mission_id)
