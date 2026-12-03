from __future__ import annotations

import copy
import json
import os
import tempfile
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
_CUSTOM_CONFIG_PATH = Path(__file__).resolve().parents[3] / "configs" / "hospitality_custom_scenarios.json"


def load_hospitality_scenarios(config_path: Path | None = None) -> dict[str, dict[str, Any]]:
    """Load predefined Hospitality Lab maps from YAML configuration."""
    path = config_path or _CONFIG_PATH
    with open(path, "r", encoding="utf-8") as file:
        data = yaml.safe_load(file) or {}
    if not isinstance(data, dict):
        raise ValueError("Hospitality scenarios config must be a mapping")
    if config_path is None and _CUSTOM_CONFIG_PATH.exists():
        try:
            custom = json.loads(_CUSTOM_CONFIG_PATH.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ValueError(f"Hospitality custom scenario storage is unreadable: {exc}") from exc
        if not isinstance(custom, dict):
            raise ValueError("Hospitality custom scenario storage must be an object")
        data.update(custom)
    return copy.deepcopy(data)


def load_custom_hospitality_scenarios() -> dict[str, dict[str, Any]]:
    """Load only user-created Hospitality scenarios."""
    if not _CUSTOM_CONFIG_PATH.exists():
        return {}
    try:
        value = json.loads(_CUSTOM_CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"Hospitality custom scenario storage is unreadable: {exc}") from exc
    if not isinstance(value, dict) or not all(isinstance(key, str) and isinstance(item, dict) for key, item in value.items()):
        raise ValueError("Hospitality custom scenario storage must contain an object of records")
    return copy.deepcopy(value)


def all_hospitality_scenario_ids() -> list[str]:
    return list(load_hospitality_scenarios().keys())


def save_custom_hospitality_scenarios(scenarios: dict[str, dict[str, Any]]) -> None:
    """Persist custom Hospitality scenarios atomically under the project config directory."""
    _CUSTOM_CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=_CUSTOM_CONFIG_PATH.parent, prefix=f"{_CUSTOM_CONFIG_PATH.name}.", suffix=".tmp", delete=False) as file:
            temporary_path = file.name
            json.dump(scenarios, file, indent=2, sort_keys=True)
            file.write("\n")
            file.flush()
            os.fsync(file.fileno())
        os.replace(temporary_path, _CUSTOM_CONFIG_PATH)
        temporary_path = None
    finally:
        if temporary_path:
            try:
                os.unlink(temporary_path)
            except FileNotFoundError:
                pass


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
