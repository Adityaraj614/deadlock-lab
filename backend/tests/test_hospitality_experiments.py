"""Tests for independent Hospitality experiment execution and persistence."""

from pathlib import Path

import pytest

from app.hospitality.experiments.runner import _aggregate, rank_aggregates, run_single
from app.hospitality.experiments.schemas import HospitalityExperimentRequest
from app.hospitality.experiments.storage import HospitalityExperimentStore
from app.hospitality.rl.service import HospitalityRLService


def test_static_configuration_defaults_to_no_dynamic_arrivals() -> None:
    request = HospitalityExperimentRequest()
    assert request.workload == "static"
    assert request.dynamic_arrivals == 0


def test_configuration_rejects_invalid_static_dynamic_combination() -> None:
    with pytest.raises(ValueError):
        HospitalityExperimentRequest(workload="static", dynamic_arrivals=1)


def test_rankings_use_metric_direction_and_joint_best() -> None:
    aggregates = {
        "full": {"runs": 2, "successful_runs": 2, "avg_completion_rate": 100, "avg_makespan": 10},
        "rl": {"runs": 2, "successful_runs": 2, "avg_completion_rate": 100, "avg_makespan": 10},
        "priority": {"runs": 2, "successful_runs": 1, "avg_completion_rate": 0, "avg_makespan": 2},
    }
    rankings = rank_aggregates(aggregates)
    assert rankings["completion_rate"] == ["full", "rl"]
    assert rankings["makespan"] == ["full", "rl"]


def test_aggregate_excludes_failed_partial_metrics_but_preserves_failure_count() -> None:
    rows = [
        {
            "strategy": "priority",
            "run_status": "completed",
            "completion_rate": 100,
            "makespan": 20,
            "deadlocks_detected": 0,
        },
        {
            "strategy": "priority",
            "run_status": "failed",
            "completion_rate": 0,
            "makespan": 5,
            "deadlocks_detected": 1,
        },
    ]
    aggregate = _aggregate(rows, "priority")
    assert aggregate["runs"] == 2
    assert aggregate["successful_runs"] == 1
    assert aggregate["failed_runs"] == 1
    assert aggregate["avg_completion_rate"] == 100.0
    assert aggregate["min_makespan"] == 20.0
    assert aggregate["max_makespan"] == 20.0
    assert aggregate["avg_deadlocks_detected"] == 0.0


def test_aggregate_returns_null_metrics_when_all_runs_fail() -> None:
    aggregate = _aggregate(
        [{"strategy": "priority", "run_status": "failed", "completion_rate": 0}],
        "priority",
    )
    assert aggregate["successful_runs"] == 0
    assert aggregate["failed_runs"] == 1
    assert aggregate["avg_completion_rate"] is None
    assert aggregate["min_completion_rate"] is None


def test_atomic_store_handles_malformed_file_and_round_trip(tmp_path: Path) -> None:
    path = tmp_path / "results.json"
    path.write_text("not json", encoding="utf-8")
    store = HospitalityExperimentStore(path)
    record = {"experiment_id": "exp-1", "status": "completed"}
    assert store.list() == []
    store.save(record)
    assert store.get("exp-1") == record
    assert store.delete("exp-1") is True
    assert store.get("exp-1") is None


def test_dynamic_run_uses_real_engine_and_records_metrics(tmp_path: Path) -> None:
    config = {
        "workload": "dynamic",
        "dynamic_arrivals": 1,
        "dynamic_start": 4,
        "dynamic_interval": 5,
        "priority_min": 1,
        "priority_max": 3,
        "max_steps": 60,
    }
    row = run_single(config, "bistro_narrow_aisle", "full", 17)
    assert row["run_status"] in {"completed", "failed"}
    assert row["total_requests"] >= 4
    assert "max_request_wait" in row
    assert "distance_per_completed_request" in row


def test_rl_run_requires_and_loads_hospitality_checkpoint() -> None:
    service = HospitalityRLService()
    model_id, model = service.get_loaded_model("hospitality_ppo")
    assert model_id == "hospitality_ppo"
    assert model is not None
