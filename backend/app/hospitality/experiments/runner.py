"""Independent, reproducible Hospitality experiment execution."""

from __future__ import annotations

from datetime import datetime, timezone
import random
from typing import Any, Callable, Optional
import uuid

import numpy as np

from app.hospitality.models import HospitalityStrategy
from app.hospitality.rl.benchmark import ALL_HOSPITALITY_STRATEGIES
from app.hospitality.rl.env import PREDEFINED_SCENARIOS, ScheduledInjection
from app.hospitality.rl.service import HospitalityRLService
from app.hospitality.rl.trainer import run_hospitality_episode
from app.hospitality.scenario_loader import build_hospitality_state
from app.hospitality.scenario_loader import all_hospitality_scenario_ids

METRIC_DIRECTIONS: dict[str, str] = {
    "completion_rate": "max",
    "makespan": "min",
    "avg_request_wait": "min",
    "max_request_wait": "min",
    "avg_service_time": "min",
    "total_path_length": "min",
    "distance_per_completed_request": "min",
    "throughput": "max",
    "resource_waits": "min",
    "agent_utilization": "max",
    "deadlocks_detected": "min",
    "deadlock_incidents": "min",
    "deadlock_steps": "min",
    "recovery_attempts": "min",
    "successful_recoveries": "max",
    "congestion_exposure": "min",
    "fairness": "max",
}


def _schedule_for(scenario: str, seed: int, count: int, start: int, interval: int, pmin: int, pmax: int, max_steps: int) -> list[ScheduledInjection]:
    state = build_hospitality_state(scenario, strategy=HospitalityStrategy.FULL, max_steps=max_steps, seed=seed)
    rng = random.Random(seed)
    schedule: list[ScheduledInjection] = []
    for index in range(count):
        schedule.append(ScheduledInjection(
            trigger_step=start + index * interval,
            target_id=state.targets[index % len(state.targets)].id,
            station_id=state.stations[index % len(state.stations)].id,
            priority=rng.randint(pmin, pmax),
        ))
    return schedule


def _augment_metrics(row: dict[str, Any], max_steps: int) -> dict[str, Any]:
    return row


def run_single(config: dict[str, Any], scenario: str, strategy: str, seed: int, model: Any = None) -> dict[str, Any]:
    schedule = None
    dynamic = config["workload"] == "dynamic"
    if dynamic:
        schedule = _schedule_for(scenario, seed, config["dynamic_arrivals"], config["dynamic_start"], config["dynamic_interval"], config["priority_min"], config["priority_max"], config["max_steps"])
    try:
        row = run_hospitality_episode(
            scenario_name=scenario,
            strategy=strategy,
            max_steps=config["max_steps"],
            seed=seed,
            model=model,
            dynamic_requests=dynamic,
            deterministic=True,
            injection_schedule=schedule,
        )
        row["status"] = row.get("status", "unknown")
        row["error"] = None
        row["run_status"] = "completed" if row["status"] == "completed" else "failed"
        return _augment_metrics(row, config["max_steps"])
    except Exception as exc:  # record a failed run instead of dropping it
        return {
            "scenario": scenario,
            "strategy": strategy,
            "seed": seed,
            "run_status": "failed",
            "status": "failed",
            "error": f"{type(exc).__name__}: {exc}",
        }


def _aggregate(rows: list[dict[str, Any]], strategy: str) -> dict[str, Any]:
    successful = [row for row in rows if row.get("run_status") == "completed"]
    result: dict[str, Any] = {"strategy": strategy, "runs": len(rows), "successful_runs": len(successful), "failed_runs": len(rows) - len(successful)}
    for metric in METRIC_DIRECTIONS:
        # Failed/deadlocked runs remain in the raw result rows for auditability,
        # but their partial metrics must not be presented as successful-run
        # performance. Rankings already apply this rule; aggregates must match.
        values = [float(row[metric]) for row in successful if row.get(metric) is not None]
        result[f"avg_{metric}"] = round(float(np.mean(values)), 4) if values else None
        result[f"std_{metric}"] = round(float(np.std(values)), 4) if values else None
        result[f"min_{metric}"] = round(float(np.min(values)), 4) if values else None
        result[f"max_{metric}"] = round(float(np.max(values)), 4) if values else None
    return result


def rank_aggregates(aggregates: dict[str, dict[str, Any]], tolerance: float = 1e-6) -> dict[str, list[str]]:
    rankings: dict[str, list[str]] = {}
    for metric, direction in METRIC_DIRECTIONS.items():
        values = {strategy: data.get(f"avg_{metric}") for strategy, data in aggregates.items() if data.get(f"avg_{metric}") is not None and data.get("successful_runs", 0) == data.get("runs", 0) and data.get("runs", 0) > 0}
        if not values:
            rankings[metric] = []
            continue
        best = (max if direction == "max" else min)(values.values())
        rankings[metric] = [strategy for strategy, value in values.items() if abs(value - best) <= tolerance]
    return rankings


def run_experiment(config: dict[str, Any], rl_service: HospitalityRLService, progress_callback: Optional[Callable[[int, int, int], None]] = None) -> dict[str, Any]:
    scenarios = all_hospitality_scenario_ids() if "all" in config["scenarios"] else list(config["scenarios"])
    strategies = [item.lower() for item in config["strategies"]]
    for strategy in strategies:
        if strategy not in ALL_HOSPITALITY_STRATEGIES:
            raise ValueError(f"Unsupported Hospitality strategy '{strategy}'")
    model = None
    model_id = config.get("rl_model_id")
    if "rl" in strategies:
        model_id, model = rl_service.get_loaded_model(model_id)
    rows: list[dict[str, Any]] = []
    total = len(scenarios) * len(strategies) * config["runs"]
    completed = 0
    for scenario in scenarios:
        if scenario not in all_hospitality_scenario_ids():
            raise ValueError(f"Unknown Hospitality scenario '{scenario}'")
        for strategy in strategies:
            for run_index in range(config["runs"]):
                seed = config["seed"] + run_index
                row = run_single(config, scenario, strategy, seed, model=model if strategy == "rl" else None)
                row["run_index"] = run_index
                rows.append(row)
                completed += 1
                if progress_callback is not None:
                    progress_callback(completed, total, int(row.get("run_status") == "failed"))
    aggregates = {strategy: _aggregate([row for row in rows if row["strategy"] == strategy], strategy) for strategy in strategies}
    return {
        "experiment_id": str(uuid.uuid4()),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "status": "completed",
        "configuration": {**config, "scenarios": scenarios, "strategies": strategies},
        "rl_model_id": model_id,
        "total_runs": total,
        "completed_runs": completed,
        "failed_runs": sum(1 for row in rows if row.get("run_status") == "failed"),
        "runs": rows,
        "aggregates": aggregates,
        "rankings": rank_aggregates(aggregates),
    }
