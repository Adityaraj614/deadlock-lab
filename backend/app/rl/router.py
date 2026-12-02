"""FastAPI router for Warehouse Lab Reinforcement Learning & Benchmarking."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel, Field

from app.rl.benchmark import run_benchmark_suite
from app.rl.results import list_results, save_result
from app.rl.service import get_rl_service


router = APIRouter(prefix="/api/rl", tags=["rl"])


class TrainRequest(BaseModel):
    model_name: str = Field(default="warehouse_ppo", min_length=1, max_length=64)
    scenario_name: str = Field(default="mixed", min_length=1)
    total_episodes: int = Field(default=150, ge=5, le=5000)
    max_steps_per_episode: int = Field(default=80, ge=10, le=500)
    rollout_min_transitions: int = Field(default=512, ge=32, le=16384)
    learning_rate: float = Field(default=5e-4, gt=0.0, le=0.1)
    gamma: float = Field(default=0.99, gt=0.0, le=1.0)
    gae_lambda: float = Field(default=0.95, ge=0.0, le=1.0)
    clip_eps: float = Field(default=0.2, gt=0.0, lt=1.0)
    ppo_epochs: int = Field(default=4, ge=1, le=20)
    minibatch_size: int = Field(default=128, ge=16, le=2048)
    entropy_coef: float = Field(default=0.025, ge=0.0, le=1.0)
    value_coef: float = Field(default=0.5, gt=0.0, le=5.0)
    hidden_dim: int = Field(default=128, ge=32, le=512)
    save_interval: int = Field(default=50, ge=1, le=1000)
    device: str = Field(default="auto")
    lr_schedule: str = Field(default="linear")
    seed: int = Field(default=42, ge=0)
    sync: bool = False


class LoadModelRequest(BaseModel):
    model_id: str = Field(min_length=1)


class SaveModelRequest(BaseModel):
    model_name: str = Field(min_length=1, max_length=64)
    source_model_id: Optional[str] = None


class EvaluateRequest(BaseModel):
    model_id: Optional[str] = None
    scenarios: Optional[list[str]] = None
    episodes_per_scenario: int = Field(default=1, ge=1, le=20)
    max_steps: int = Field(default=100, ge=10, le=500)
    seed: int = Field(default=1000, ge=0)


class BenchmarkRequest(BaseModel):
    layouts: Optional[list[str]] = None
    unseen_seeds: Optional[list[int]] = Field(default_factory=lambda: [101, 202, 303])
    strategies: Optional[list[str]] = None
    max_steps: int = Field(default=100, ge=10, le=500)
    rl_model_id: Optional[str] = None


@router.get("/models")
def list_rl_models() -> dict[str, Any]:
    service = get_rl_service()
    status = service.get_status()
    return {
        "models": service.list_models(),
        "loaded_model_id": status.get("loaded_model_id"),
        "device": status.get("device"),
        "cuda_available": status.get("cuda_available"),
        "cuda_device_name": status.get("cuda_device_name"),
    }


@router.post("/models/load")
def load_rl_model(payload: LoadModelRequest) -> dict[str, Any]:
    service = get_rl_service()
    try:
        meta = service.load_model(payload.model_id)
        return {"status": "loaded", "model": meta}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/models/save")
def save_rl_model(payload: SaveModelRequest) -> dict[str, Any]:
    service = get_rl_service()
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
def delete_rl_model(model_id: str) -> dict[str, str]:
    service = get_rl_service()
    try:
        service.delete_model(model_id)
        return {"message": f"RL model '{model_id}' deleted"}
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/train")
def start_rl_training(payload: TrainRequest = Body(default_factory=TrainRequest)) -> dict[str, Any]:
    service = get_rl_service()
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
def stop_rl_training() -> dict[str, Any]:
    return get_rl_service().stop_training()


@router.get("/train/status")
def get_rl_training_status() -> dict[str, Any]:
    return get_rl_service().get_status()


@router.post("/evaluate")
def evaluate_rl_policy(payload: EvaluateRequest = Body(default_factory=EvaluateRequest)) -> dict[str, Any]:
    service = get_rl_service()
    try:
        result = service.evaluate(
            model_id=payload.model_id,
            scenarios=payload.scenarios,
            episodes_per_scenario=payload.episodes_per_scenario,
            max_steps=payload.max_steps,
            seed=payload.seed,
        )
        return save_result("evaluation", result)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to evaluate checkpoint: {exc}") from exc


@router.post("/benchmark")
def run_rl_benchmark(payload: BenchmarkRequest = Body(default_factory=BenchmarkRequest)) -> dict[str, Any]:
    try:
        result = run_benchmark_suite(
            layouts=payload.layouts,
            unseen_seeds=payload.unseen_seeds,
            strategies=payload.strategies,
            max_steps=payload.max_steps,
            rl_model_id=payload.rl_model_id,
        )
        return save_result("benchmark", result)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except (OSError, RuntimeError, KeyError, EOFError) as exc:
        raise HTTPException(status_code=422, detail=f"Unable to run benchmark: {exc}") from exc


@router.get("/results")
def list_rl_results() -> dict[str, Any]:
    """List persisted evaluation and benchmark results for later comparison."""
    return {"results": list_results()}
