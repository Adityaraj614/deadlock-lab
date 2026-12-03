"""Hospitality Experiments API."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.hospitality.experiments.schemas import HospitalityExperimentRequest
from app.hospitality.experiments.service import get_hospitality_experiment_service
from app.hospitality.rl.benchmark import ALL_HOSPITALITY_STRATEGIES
from app.hospitality.scenario_loader import all_hospitality_scenario_ids

router = APIRouter(prefix="/api/hospitality/experiments", tags=["hospitality-experiments"])


@router.get("/options")
def experiment_options() -> dict[str, object]:
    return {"scenarios": all_hospitality_scenario_ids(), "strategies": list(ALL_HOSPITALITY_STRATEGIES), "metrics": ["completion_rate", "makespan", "avg_request_wait", "throughput", "deadlocks_detected", "fairness"]}


@router.post("/start")
def start_experiment(payload: HospitalityExperimentRequest) -> dict[str, object]:
    try:
        return get_hospitality_experiment_service().start(payload)
    except (FileNotFoundError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/status/{experiment_id}")
def experiment_status(experiment_id: str) -> dict[str, object]:
    result = get_hospitality_experiment_service().status(experiment_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Hospitality experiment '{experiment_id}' not found")
    return result


@router.get("")
def list_experiments() -> dict[str, object]:
    return {"experiments": get_hospitality_experiment_service().list()}


@router.get("/{experiment_id}")
def get_experiment(experiment_id: str) -> dict[str, object]:
    result = get_hospitality_experiment_service().get(experiment_id)
    if result is None:
        raise HTTPException(status_code=404, detail=f"Hospitality experiment '{experiment_id}' not found")
    return result


@router.delete("/{experiment_id}")
def delete_experiment(experiment_id: str) -> dict[str, object]:
    try:
        deleted = get_hospitality_experiment_service().delete(experiment_id)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Hospitality experiment '{experiment_id}' not found")
    return {"experiment_id": experiment_id, "deleted": True}
