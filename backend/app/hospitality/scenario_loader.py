from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import yaml

from app.hospitality.models import (
    CustomerRequest,
    FacilityType,
    HospitalityMetrics,
    HospitalityObstacle,
    HospitalityScenarioSummary,
    HospitalityState,
    HospitalityStrategy,
    PassingBay,
    ResourceStation,
    ServiceAgent,
    ServiceTarget,
)


_CONFIG_PATH = Path(__file__).resolve().parents[3] / "configs" / "hospitality_scenarios.yaml"


def load_hospitality_scenarios(config_path: Path | None = None) -> dict[str, dict[str, Any]]:
    """Load predefined Hospitality Lab maps from YAML configuration."""
    path = config_path or _CONFIG_PATH
    with open(path, "r", encoding="utf-8") as file:
        data = yaml.safe_load(file) or {}
    if not isinstance(data, dict):
        raise ValueError("Hospitality scenarios config must be a mapping")
    return copy.deepcopy(data)


def get_hospitality_scenario(map_id: str, config_path: Path | None = None) -> dict[str, Any]:
    """Return a single Hospitality Lab map definition or raise KeyError."""
    scenarios = load_hospitality_scenarios(config_path)
    if map_id not in scenarios:
        raise KeyError(f"Unknown hospitality scenario '{map_id}'")
    return copy.deepcopy(scenarios[map_id])


def list_hospitality_summaries(config_path: Path | None = None) -> list[HospitalityScenarioSummary]:
    """Return typed summary records for all predefined hospitality scenarios."""
    scenarios = load_hospitality_scenarios(config_path)
    summaries: list[HospitalityScenarioSummary] = []
    for map_id, raw in scenarios.items():
        summaries.append(
            HospitalityScenarioSummary(
                id=raw.get("id", map_id),
                name=raw["name"],
                facility_type=FacilityType(raw["facility_type"]),
                subtitle=raw.get("subtitle", ""),
                grid_width=raw["grid_width"],
                grid_height=raw["grid_height"],
                description=raw.get("description", ""),
                agent_count=len(raw.get("agents", [])),
                station_count=len(raw.get("stations", [])),
                target_count=len(raw.get("targets", [])),
                request_count=len(raw.get("initial_requests", [])),
            )
        )
    return summaries


def build_hospitality_state(
    map_id: str,
    strategy: str | HospitalityStrategy = HospitalityStrategy.FULL,
    max_steps: int = 120,
    seed: int = 0,
    config_path: Path | None = None,
) -> HospitalityState:
    """Build a fresh, validated HospitalityState from the YAML scenario definition."""
    if max_steps < 1:
        raise ValueError("max_steps must be at least 1")
    strategy_enum = (
        strategy
        if isinstance(strategy, HospitalityStrategy)
        else HospitalityStrategy(str(strategy).lower())
    )
    raw = get_hospitality_scenario(map_id, config_path=config_path)
    requests = [
        CustomerRequest.model_validate(
            {
                **req,
                "effective_priority": float(req.get("priority", 2)),
            }
        )
        for req in raw.get("initial_requests", [])
    ]
    return HospitalityState(
        map_id=raw.get("id", map_id),
        map_name=raw["name"],
        facility_type=FacilityType(raw["facility_type"]),
        subtitle=raw.get("subtitle", ""),
        description=raw.get("description", ""),
        strategy=strategy_enum.value,
        status="ready",
        current_step=0,
        max_steps=max_steps,
        seed=seed,
        grid_width=raw["grid_width"],
        grid_height=raw["grid_height"],
        passing_bays=[PassingBay.model_validate(b) for b in raw.get("passing_bays", [])],
        obstacles=[HospitalityObstacle.model_validate(o) for o in raw.get("obstacles", [])],
        stations=[ResourceStation.model_validate(s) for s in raw.get("stations", [])],
        targets=[ServiceTarget.model_validate(t) for t in raw.get("targets", [])],
        agents=[ServiceAgent.model_validate(a) for a in raw.get("agents", [])],
        requests=requests,
        metrics=HospitalityMetrics(total_requests=len(requests)),
    )
