"""FastAPI router for Hospitality Lab Reinforcement Learning & Benchmarking."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, HTTPException

from app.hospitality.rl.benchmark import run_hospitality_benchmark_suite
from app.hospitality.rl.schemas import (
    HospitalityBenchmarkRequest,
    HospitalityEvaluateRequest,
    HospitalityLoadModelRequest,
    HospitalitySaveModelRequest,
    HospitalityTrainRequest,
)
from app.hospitality.rl.service import get_hospitality_rl_service

router = APIRouter(prefix="/api/hospitality/rl", tags=["hospitality-rl"])


@router.get("/models")
def list_hospitality_rl_models() -> dict[str, Any]:
    service = get_hospitality_rl_service()
    status = service.get_status()
    return {
        "domain": "hospitality",
        "models": service.list_models(),
        "loaded_model_id": status.get("loaded_model_id"),
        "device": status.get("device"),
        "cuda_available": status.get("cuda_available"),
        "cuda_device_name": status.get("cuda_device_name"),
    }


@router.get("/models/{model_id}")
def get_hospitality_rl_model_metadata(model_id: str) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    try:
        return service.get_model_metadata(model_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/models/load")
def load_hospitality_rl_model(payload: HospitalityLoadModelRequest) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    try:
        meta = service.load_model(payload.model_id)
        return {"status": "loaded", "model": meta}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/models/save")
def save_hospitality_rl_model(payload: HospitalitySaveModelRequest) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    try:
        meta = service.save_model_as(payload.model_name, source_model_id=payload.source_model_id)
        return {"status": "saved", "model": meta}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to save checkpoint: {exc}") from exc


@router.delete("/models/{model_id}")
def delete_hospitality_rl_model(model_id: str) -> dict[str, str]:
    service = get_hospitality_rl_service()
    try:
        service.delete_model(model_id)
        return {"message": f"Hospitality RL model '{model_id}' deleted"}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/train")
def start_hospitality_rl_training(
    payload: HospitalityTrainRequest = Body(default_factory=HospitalityTrainRequest),
) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    params = payload.model_dump()
    sync = bool(params.pop("sync", False))
    try:
        if sync:
            result = service.train_sync(params)
            return {"status": "completed", **result}
        return service.start_training(params)
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/train/stop")
def stop_hospitality_rl_training() -> dict[str, Any]:
    return get_hospitality_rl_service().stop_training()


@router.get("/train/status")
def get_hospitality_rl_training_status() -> dict[str, Any]:
    return get_hospitality_rl_service().get_status()


@router.post("/evaluate")
def evaluate_hospitality_rl_policy(
    payload: HospitalityEvaluateRequest = Body(default_factory=HospitalityEvaluateRequest),
) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    try:
        result = service.evaluate(
            model_id=payload.model_id,
            scenarios=payload.scenarios,
            seeds=payload.seeds,
            episodes_per_scenario=payload.episodes_per_scenario,
            max_steps=payload.max_steps,
            dynamic_requests=payload.dynamic_requests,
            seed=payload.seed,
        )
        return service.save_result("evaluation", result)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to evaluate checkpoint: {exc}") from exc


@router.post("/benchmark")
def run_hospitality_rl_benchmark(
    payload: HospitalityBenchmarkRequest = Body(default_factory=HospitalityBenchmarkRequest),
) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    try:
        result = run_hospitality_benchmark_suite(
            scenarios=payload.scenarios,
            seeds=payload.seeds,
            strategies=payload.strategies,
            max_steps=payload.max_steps,
            dynamic_requests=payload.dynamic_requests,
            rl_model_id=payload.rl_model_id,
            rl_service=service,
        )
        return service.save_result("benchmark", result)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to run benchmark: {exc}") from exc


@router.get("/results")
def list_hospitality_rl_results() -> dict[str, Any]:
    return {"results": get_hospitality_rl_service().list_results()}
