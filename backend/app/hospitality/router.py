"""FastAPI router for Hospitality Lab simulation and scenarios."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel, Field

from app.hospitality.models import HospitalityStrategy
from app.hospitality.scenario_loader import (
    get_hospitality_scenario,
    list_hospitality_summaries,
)
from app.hospitality.session import HospitalitySession

router = APIRouter(prefix="/api/hospitality", tags=["hospitality"])

_HOSPITALITY_SESSION = HospitalitySession()


def get_hospitality_session() -> HospitalitySession:
    """Return the active Hospitality Lab session instance."""
    return _HOSPITALITY_SESSION


class LoadHospitalityScenarioRequest(BaseModel):
    strategy: str = "full"
    max_steps: int = Field(default=120, ge=1, le=2000)
    seed: int = Field(default=0, ge=0)
    rl_model_id: Optional[str] = None


class StepHospitalityRequest(BaseModel):
    strategy: Optional[str] = None
    rl_model_id: Optional[str] = None


class RunHospitalityRequest(BaseModel):
    steps: Optional[int] = None
    max_steps: Optional[int] = None
    strategy: Optional[str] = None
    rl_model_id: Optional[str] = None


class SetStrategyRequest(BaseModel):
    strategy: str
    rl_model_id: Optional[str] = None


class InjectCustomerRequest(BaseModel):
    target_id: Optional[str] = None
    station_id: Optional[str] = None
    priority: int = Field(default=2, ge=1, le=5)
    label: Optional[str] = None
    request_type: Optional[str] = None


def _parse_strategy(value: str) -> HospitalityStrategy:
    try:
        return HospitalityStrategy(value.strip().lower())
    except (AttributeError, ValueError) as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid hospitality strategy '{value}'. Must be one of: {[s.value for s in HospitalityStrategy]}",
        ) from exc


def _require_loaded_session() -> HospitalitySession:
    if not _HOSPITALITY_SESSION.loaded:
        raise HTTPException(status_code=409, detail="Load a hospitality scenario first")
    return _HOSPITALITY_SESSION


@router.get("/scenarios")
def list_hospitality_scenarios_endpoint() -> dict[str, list[dict[str, Any]]]:
    summaries = list_hospitality_summaries()
    return {"scenarios": [s.model_dump(mode="json") for s in summaries]}


@router.get("/scenarios/{map_id}")
def get_hospitality_scenario_endpoint(map_id: str) -> dict[str, Any]:
    try:
        return get_hospitality_scenario(map_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Hospitality scenario '{map_id}' not found") from exc


@router.post("/scenario/load/{map_id}")
def load_hospitality_scenario_endpoint(
    map_id: str,
    payload: LoadHospitalityScenarioRequest = Body(default_factory=LoadHospitalityScenarioRequest),
) -> dict[str, Any]:
    strategy = _parse_strategy(payload.strategy)
    try:
        _HOSPITALITY_SESSION.load(
            map_id=map_id,
            strategy=strategy,
            max_steps=payload.max_steps,
            seed=payload.seed,
            rl_model_id=payload.rl_model_id,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=f"Hospitality scenario '{map_id}' not found") from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return _HOSPITALITY_SESSION.serialize_state()


@router.post("/simulate/strategy")
def set_hospitality_strategy_endpoint(payload: SetStrategyRequest) -> dict[str, Any]:
    session = _require_loaded_session()
    strategy = _parse_strategy(payload.strategy)
    try:
        session.set_strategy(strategy, rl_model_id=payload.rl_model_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return session.serialize_state()


@router.post("/simulate/step")
def step_hospitality_simulation(
    payload: Optional[StepHospitalityRequest] = Body(default=None),
) -> dict[str, Any]:
    session = _require_loaded_session()
    if payload and (payload.strategy is not None or payload.rl_model_id is not None):
        target_strat = _parse_strategy(payload.strategy) if payload.strategy is not None else session.strategy
        try:
            session.set_strategy(target_strat, rl_model_id=payload.rl_model_id)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    try:
        session.step()
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return session.serialize_state()


@router.post("/simulate/run")
def run_hospitality_simulation(
    payload: Optional[RunHospitalityRequest] = Body(default=None),
) -> dict[str, Any]:
    session = _require_loaded_session()
    if payload and (payload.strategy is not None or payload.rl_model_id is not None):
        target_strat = _parse_strategy(payload.strategy) if payload.strategy is not None else session.strategy
        try:
            session.set_strategy(target_strat, rl_model_id=payload.rl_model_id)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
    steps = None
    if payload is not None:
        steps = payload.steps if payload.steps is not None else payload.max_steps
    if steps is not None and steps < 1:
        raise HTTPException(status_code=400, detail="steps must be a positive integer")
    try:
        session.run(steps=steps)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return session.serialize_state()


@router.post("/simulate/pause")
def pause_hospitality_simulation() -> dict[str, Any]:
    session = _require_loaded_session()
    session.pause()
    return session.serialize_state()


@router.post("/simulate/resume")
def resume_hospitality_simulation() -> dict[str, Any]:
    session = _require_loaded_session()
    session.resume()
    return session.serialize_state()


@router.post("/simulate/reset")
def reset_hospitality_simulation() -> dict[str, Any]:
    session = _require_loaded_session()
    session.reset()
    return session.serialize_state()


@router.get("/simulate/replay")
def get_hospitality_replay() -> dict[str, list[dict[str, Any]]]:
    return {"snapshots": _HOSPITALITY_SESSION.replay}


@router.post("/requests")
def inject_hospitality_request(payload: InjectCustomerRequest) -> dict[str, Any]:
    session = _require_loaded_session()
    try:
        session.inject_request(
            target_id=payload.target_id,
            station_id=payload.station_id,
            priority=payload.priority,
            label=payload.label,
            request_type=payload.request_type,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return session.serialize_state()


@router.get("/metrics")
def get_hospitality_metrics() -> dict[str, Any]:
    return _HOSPITALITY_SESSION.metrics.model_dump(mode="json")
