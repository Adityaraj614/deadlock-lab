"""FastAPI router for Drone Lab Simulation, Training, Checkpoints, and Analytics."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Optional

import torch
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.drone.experiments.analytics import compare_experiments
from app.drone.experiments.schemas import (
    CompareExperimentsRequest,
    CreateExperimentRequest,
    EvaluateExperimentRequest,
    SaveModelAsRequest,
    UpdateExperimentRequest,
    get_defaults_payload,
)
from app.drone.experiments.service import get_drone_experiment_service
from app.rl.ppo import resolve_device

router = APIRouter(prefix="/api/drone-lab", tags=["drone-lab-experiments"])


@router.get("/defaults")
def get_drone_lab_defaults() -> dict[str, Any]:
    dev, note = resolve_device("auto")
    return {
        **get_defaults_payload(),
        "device": str(dev),
        "deviceNote": note,
        "cudaAvailable": torch.cuda.is_available(),
        "cudaDeviceName": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
    }


@router.get("/experiments")
def list_drone_experiments(
    track: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return {"experiments": service.list_experiments(track=track, status=status)}


@router.post("/experiments")
def create_drone_experiment(payload: CreateExperimentRequest) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.create_experiment(payload)


@router.get("/experiments/{exp_id}")
def get_drone_experiment(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.get_experiment(exp_id)


@router.patch("/experiments/{exp_id}")
def update_drone_experiment(exp_id: str, payload: UpdateExperimentRequest) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.update_experiment(exp_id, payload)


@router.delete("/experiments/{exp_id}")
def delete_drone_experiment(exp_id: str) -> dict[str, str]:
    service = get_drone_experiment_service()
    return service.delete_experiment(exp_id)


@router.post("/experiments/{exp_id}/start")
def start_drone_experiment(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.start_experiment(exp_id)


@router.post("/experiments/{exp_id}/pause")
def pause_drone_experiment(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.pause_experiment(exp_id)


@router.post("/experiments/{exp_id}/resume")
def resume_drone_experiment(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.resume_experiment(exp_id)


@router.post("/experiments/{exp_id}/stop")
def stop_drone_experiment(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.stop_experiment(exp_id)


@router.post("/experiments/{exp_id}/reset")
def reset_drone_experiment(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.reset_experiment(exp_id)


@router.post("/experiments/{exp_id}/evaluate")
def evaluate_drone_experiment(
    exp_id: str,
    payload: Optional[EvaluateExperimentRequest] = None,
) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.evaluate_experiment(exp_id, payload or EvaluateExperimentRequest())


@router.get("/experiments/{exp_id}/state")
def get_drone_experiment_state(exp_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.get_live_state(exp_id)


@router.get("/experiments/{exp_id}/stream")
async def stream_drone_experiment_state(exp_id: str) -> StreamingResponse:
    service = get_drone_experiment_service()
    # Ensure experiment exists before starting stream
    service.get_experiment(exp_id)

    async def event_generator():
        while True:
            try:
                snapshot = service.get_live_state(exp_id)
            except HTTPException:
                break
            yield f"data: {json.dumps(snapshot)}\n\n"
            if snapshot.get("status") in ("completed", "failed", "cancelled"):
                break
            await asyncio.sleep(0.25)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/models")
def list_drone_models(track: Optional[str] = Query(default=None)) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return {"models": service.list_models(track=track)}


@router.get("/models/{model_id}")
def get_drone_model(model_id: str) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.get_model_metadata(model_id)


@router.post("/models/{model_id}/save-as")
def save_drone_model_as(model_id: str, payload: SaveModelAsRequest) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return service.save_model_as(model_id, payload.modelName)


@router.delete("/models/{model_id}")
def delete_drone_model(model_id: str) -> dict[str, str]:
    service = get_drone_experiment_service()
    return service.delete_model(model_id)


@router.get("/analytics/overview")
def get_drone_analytics_overview() -> dict[str, Any]:
    service = get_drone_experiment_service()
    all_exps = service.list_experiments()
    show_exps = [e for e in all_exps if e.get("track") == "show"]
    mission_exps = [e for e in all_exps if e.get("track") == "mission"]
    models = service.list_models()
    return {
        "totalExperiments": len(all_exps),
        "completedExperiments": sum(1 for e in all_exps if e.get("status") == "completed"),
        "runningExperiments": sum(1 for e in all_exps if e.get("status") in ("running", "paused", "initializing", "queued")),
        "showExperiments": len(show_exps),
        "missionExperiments": len(mission_exps),
        "savedModels": len(models),
        "recentExperiments": all_exps[:10],
    }


@router.post("/analytics/compare")
def compare_drone_experiments(payload: CompareExperimentsRequest) -> dict[str, Any]:
    service = get_drone_experiment_service()
    return compare_experiments(payload.track, payload.experimentIds, service.store)
