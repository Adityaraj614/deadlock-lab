"""FastAPI router for Drone Lab environments."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body

from app.drone.services import environment_store

router = APIRouter(tags=["drone-lab"])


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
