"""Asynchronous Hospitality experiment service with durable history."""

from __future__ import annotations

from pathlib import Path
import threading
from typing import Any, Optional
import time
import uuid

from app.hospitality.experiments.runner import run_experiment
from app.hospitality.experiments.schemas import HospitalityExperimentRequest
from app.hospitality.experiments.storage import HospitalityExperimentStore
from app.hospitality.rl.policy import DEFAULT_HOSPITALITY_CHECKPOINT_DIR
from app.hospitality.rl.service import HospitalityRLService
from app.hospitality.scenario_loader import all_hospitality_scenario_ids

DEFAULT_EXPERIMENT_RESULTS_PATH = Path(__file__).resolve().parents[4] / "experiments" / "hospitality_experiment_results.json"


class HospitalityExperimentService:
    def __init__(self, results_path: Optional[Path] = None) -> None:
        self.store = HospitalityExperimentStore(results_path or DEFAULT_EXPERIMENT_RESULTS_PATH)
        self.rl_service = HospitalityRLService(checkpoint_dir=DEFAULT_HOSPITALITY_CHECKPOINT_DIR)
        self._lock = threading.Lock()
        self._jobs: dict[str, dict[str, Any]] = {}
        self._threads: dict[str, threading.Thread] = {}

    def _total_runs(self, config: HospitalityExperimentRequest) -> int:
        scenario_count = len(all_hospitality_scenario_ids()) if "all" in config.scenarios else len(config.scenarios)
        return scenario_count * len(config.strategies) * config.runs

    def start(self, request: HospitalityExperimentRequest) -> dict[str, Any]:
        config = request.model_dump(mode="json")
        experiment_id = uuid.uuid4().hex
        total = self._total_runs(request)
        job = {"experiment_id": experiment_id, "status": "running", "configuration": config, "total_runs": total, "completed_runs": 0, "failed_runs": 0, "progress_pct": 0.0, "error": None, "started_at": time.time(), "finished_at": None, "result": None}
        with self._lock:
            self._jobs[experiment_id] = job

        def worker() -> None:
            try:
                def progress(completed: int, _total: int, failed: int) -> None:
                    with self._lock:
                        job["completed_runs"] = completed
                        job["failed_runs"] += failed
                        job["progress_pct"] = round(completed / max(total, 1) * 100, 2)

                result = run_experiment(config, self.rl_service, progress_callback=progress)
                result["experiment_id"] = experiment_id
                with self._lock:
                    job.update({"status": "completed", "completed_runs": result["completed_runs"], "failed_runs": result["failed_runs"], "progress_pct": 100.0, "finished_at": time.time(), "result": result})
                self.store.save(result)
            except Exception as exc:
                with self._lock:
                    job.update({"status": "failed", "error": f"{type(exc).__name__}: {exc}", "finished_at": time.time()})

        thread = threading.Thread(target=worker, name=f"hospitality-experiment-{experiment_id}", daemon=True)
        with self._lock:
            self._threads[experiment_id] = thread
        thread.start()
        return {"experiment_id": experiment_id, "status": "running", "total_runs": total}

    def status(self, experiment_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            job = self._jobs.get(experiment_id)
            if job is not None:
                snapshot = dict(job)
                snapshot.pop("result", None)
                if snapshot["status"] == "running":
                    snapshot["progress_pct"] = round(snapshot["completed_runs"] / max(snapshot["total_runs"], 1) * 100, 2)
                return snapshot
        result = self.store.get(experiment_id)
        if result is None:
            return None
        return {"experiment_id": experiment_id, "status": result.get("status", "completed"), "total_runs": result.get("total_runs", 0), "completed_runs": result.get("completed_runs", 0), "failed_runs": result.get("failed_runs", 0), "progress_pct": 100.0}

    def get(self, experiment_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            job = self._jobs.get(experiment_id)
            if job and job.get("result") is not None:
                return job["result"]
        return self.store.get(experiment_id)

    def list(self) -> list[dict[str, Any]]:
        stored = self.store.list()
        with self._lock:
            active_ids = [key for key, value in self._jobs.items() if value.get("status") == "running"]
        active = [self.status(key) for key in active_ids]
        return [item for item in active if item] + stored

    def delete(self, experiment_id: str) -> bool:
        with self._lock:
            if experiment_id in self._jobs and self._jobs[experiment_id].get("status") == "running":
                raise RuntimeError("Cannot delete a running experiment")
            self._jobs.pop(experiment_id, None)
        return self.store.delete(experiment_id)


_SERVICE = HospitalityExperimentService()


def get_hospitality_experiment_service() -> HospitalityExperimentService:
    return _SERVICE
