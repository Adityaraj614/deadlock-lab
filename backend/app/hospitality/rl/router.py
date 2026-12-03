"""FastAPI router for Hospitality Lab Reinforcement Learning & Benchmarking."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, HTTPException

from app.hospitality.rl.benchmark import run_hospitality_benchmark_suite
from app.hospitality.rl.live import get_hospitality_live_manager
from app.hospitality.rl.schemas import (
    HospitalityBenchmarkRequest,
    HospitalityEvaluateRequest,
    HospitalityLiveCreateRequest,
    HospitalityLiveResetRequest,
    HospitalityLiveStepRequest,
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
    except ValueError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc


@router.get("/overview")
def get_hospitality_rl_overview() -> dict[str, Any]:
    return get_hospitality_rl_service().get_overview()


@router.get("/analytics")
def get_hospitality_rl_analytics(
    model_id: Optional[str] = None,
    window: int = 10,
) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    try:
        return service.get_analytics(model_id=model_id, window=window)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to read checkpoint analytics: {exc}") from exc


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


@router.get("/live/sessions")
def list_hospitality_live_sessions() -> dict[str, Any]:
    return {"sessions": get_hospitality_live_manager().list_sessions()}


@router.post("/live/sessions")
def create_hospitality_live_session(
    payload: HospitalityLiveCreateRequest = Body(default_factory=HospitalityLiveCreateRequest),
) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    manager = get_hospitality_live_manager()
    try:
        session = manager.create_session(
            rl_service=service,
            scenario_name=payload.scenario_name,
            model_id=payload.model_id,
            max_steps=payload.max_steps,
            seed=payload.seed,
            deterministic=payload.deterministic,
            dynamic_requests=payload.dynamic_requests,
        )
        return session.get_snapshot()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        detail = str(exc)
        status_code = 400 if "Unknown Hospitality scenario" in detail else 422
        raise HTTPException(status_code=status_code, detail=detail) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to initialize live session: {exc}") from exc


@router.get("/live/sessions/{session_id}")
def get_hospitality_live_session(session_id: str) -> dict[str, Any]:
    manager = get_hospitality_live_manager()
    try:
        return manager.get_session(session_id).get_snapshot()
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/live/sessions/{session_id}/step")
def step_hospitality_live_session(
    session_id: str,
    payload: Optional[HospitalityLiveStepRequest] = Body(default=None),
) -> dict[str, Any]:
    manager = get_hospitality_live_manager()
    try:
        session = manager.get_session(session_id)
        allow_when_paused = bool(payload.allow_when_paused) if payload else False
        keep_paused = bool(payload.keep_paused) if payload else False
        return session.step(
            allow_when_paused=allow_when_paused,
            keep_paused=keep_paused,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/live/sessions/{session_id}/pause")
def pause_hospitality_live_session(session_id: str) -> dict[str, Any]:
    manager = get_hospitality_live_manager()
    try:
        return manager.get_session(session_id).pause()
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/live/sessions/{session_id}/resume")
def resume_hospitality_live_session(session_id: str) -> dict[str, Any]:
    manager = get_hospitality_live_manager()
    try:
        return manager.get_session(session_id).resume()
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/live/sessions/{session_id}/reset")
def reset_hospitality_live_session(
    session_id: str,
    payload: Optional[HospitalityLiveResetRequest] = Body(default=None),
) -> dict[str, Any]:
    service = get_hospitality_rl_service()
    manager = get_hospitality_live_manager()
    try:
        return manager.reset_session(
            session_id,
            rl_service=service,
            seed=payload.seed if payload else None,
            scenario_name=payload.scenario_name if payload else None,
            model_id=payload.model_id if payload else None,
            max_steps=payload.max_steps if payload else None,
            deterministic=payload.deterministic if payload else None,
            dynamic_requests=payload.dynamic_requests if payload else None,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        detail = str(exc)
        status_code = 400 if "Unknown Hospitality scenario" in detail else 422
        raise HTTPException(status_code=status_code, detail=detail) from exc
    except (OSError, RuntimeError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to reset live session: {exc}") from exc


@router.delete("/live/sessions/{session_id}")
def delete_hospitality_live_session(session_id: str) -> dict[str, Any]:
    manager = get_hospitality_live_manager()
    try:
        manager.delete_session(session_id)
        return {"session_id": session_id, "deleted": True}
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
