"""CRUD API for user-created Hospitality scenarios."""

from __future__ import annotations

import copy

from fastapi import APIRouter, Body, HTTPException

from app.hospitality.scenario_loader import (
    get_hospitality_scenario,
    load_custom_hospitality_scenarios,
    save_custom_hospitality_scenarios,
)
from app.hospitality.scenario_validation import validate_hospitality_scenario

router = APIRouter(prefix="/api/hospitality/custom-scenarios", tags=["hospitality-scenarios"])


@router.get("")
def list_custom_hospitality_scenarios() -> dict[str, object]:
    records = load_custom_hospitality_scenarios()
    return {"scenarios": [{"id": key, "name": value.get("name", key), "facility_type": value.get("facility_type"), "grid_width": value.get("grid_width"), "grid_height": value.get("grid_height")} for key, value in records.items()]}


@router.get("/{name}")
def get_custom_hospitality_scenario(name: str) -> dict:
    record = load_custom_hospitality_scenarios().get(name)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Hospitality custom scenario '{name}' not found")
    return record


@router.post("")
def create_custom_hospitality_scenario(payload: dict = Body(...)) -> dict:
    name = payload.get("name")
    scenario = payload.get("scenario", payload)
    records = load_custom_hospitality_scenarios()
    try:
        if name in records:
            raise ValueError(f"Hospitality custom scenario '{name}' already exists")
        normalized = validate_hospitality_scenario(name, scenario)
    except ValueError as exc:
        status = 409 if "already exists" in str(exc) else 400
        raise HTTPException(status_code=status, detail=str(exc)) from exc
    records[name] = normalized
    save_custom_hospitality_scenarios(records)
    return normalized


@router.put("/{name}")
def update_custom_hospitality_scenario(name: str, payload: dict = Body(...)) -> dict:
    records = load_custom_hospitality_scenarios()
    if name not in records:
        raise HTTPException(status_code=404, detail=f"Hospitality custom scenario '{name}' not found")
    try:
        normalized = validate_hospitality_scenario(name, payload.get("scenario", payload))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    records[name] = normalized
    save_custom_hospitality_scenarios(records)
    return normalized


@router.post("/{name}/duplicate")
def duplicate_custom_hospitality_scenario(name: str, payload: dict = Body(default={})) -> dict:
    source = load_custom_hospitality_scenarios().get(name)
    if source is None:
        raise HTTPException(status_code=404, detail=f"Hospitality custom scenario '{name}' not found")
    new_name = payload.get("name") if isinstance(payload, dict) else None
    if not isinstance(new_name, str) or not new_name.strip():
        raise HTTPException(status_code=400, detail="Duplicate scenario name must be provided")
    records = load_custom_hospitality_scenarios()
    if new_name in records:
        raise HTTPException(status_code=409, detail=f"Hospitality custom scenario '{new_name}' already exists")
    try:
        normalized = validate_hospitality_scenario(new_name, copy.deepcopy(source))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    records[new_name] = normalized
    save_custom_hospitality_scenarios(records)
    return normalized


@router.delete("/{name}")
def delete_custom_hospitality_scenario(name: str) -> dict[str, str]:
    records = load_custom_hospitality_scenarios()
    if name not in records:
        raise HTTPException(status_code=404, detail=f"Hospitality custom scenario '{name}' not found")
    del records[name]
    save_custom_hospitality_scenarios(records)
    return {"message": f"Hospitality custom scenario '{name}' deleted successfully"}
