"""Thread-safe live execution session for Drone Lab Search & Rescue missions."""

from __future__ import annotations

import threading
import time
from typing import Any

from fastapi import HTTPException

from app.drone.services import environment_store, mission_store
from app.drone.simulation.sar_engine import SearchAndRescueSimulation


class MissionExecutionSession:
    """Singleton lifecycle manager for live Search & Rescue mission execution."""

    def __init__(self, tick_interval: float = 0.1) -> None:
        self._lock = threading.RLock()
        self._tick_interval = tick_interval
        self._simulation: SearchAndRescueSimulation | None = None
        self._mission: dict[str, Any] | None = None
        self._environment: dict[str, Any] | None = None
        self._thread: threading.Thread | None = None
        self._stop_event = threading.Event()
        self._result_saved = False

    def _stop_worker_locked(self) -> None:
        thread = self._thread
        self._stop_event.set()
        self._thread = None
        if thread is not None and thread.is_alive() and thread is not threading.current_thread():
            self._lock.release()
            try:
                thread.join(timeout=1.0)
            finally:
                self._lock.acquire()

    def _spawn_worker_locked(self) -> None:
        self._stop_event.clear()

        def _run_loop() -> None:
            while not self._stop_event.is_set():
                time.sleep(self._tick_interval)
                result_to_save: tuple[str, dict[str, Any]] | None = None
                with self._lock:
                    if self._stop_event.is_set() or self._simulation is None:
                        break
                    if self._simulation.status != "running":
                        break
                    try:
                        self._simulation.step(self._tick_interval)
                    except Exception as exc:  # pragma: no cover - defensive guard
                        self._simulation.status = "failed"
                        self._simulation.error_message = str(exc)
                        self._stop_event.set()
                    if self._simulation.status in ("completed", "failed"):
                        self._stop_event.set()
                        if self._simulation.status == "completed" and not self._result_saved:
                            res = self._simulation.build_result()
                            if res is not None:
                                result_to_save = (self._simulation.mission_id, res)
                                self._result_saved = True
                if result_to_save is not None:
                    mission_store.save_mission_result(result_to_save[0], result_to_save[1])

        self._thread = threading.Thread(target=_run_loop, name="drone-sar-sim", daemon=True)
        self._thread.start()

    def start_mission(self, mission_id: str, *, auto_loop: bool = True) -> dict[str, Any]:
        mission = mission_store.get_mission(mission_id)
        env_id = mission.get("environmentId") or ""
        try:
            environment = environment_store.get_environment(env_id)
        except HTTPException as exc:
            raise HTTPException(
                status_code=409,
                detail=f"Cannot start mission '{mission['name']}': environment '{env_id}' is missing or deleted.",
            ) from exc

        # Re-validate mission against the live environment before running
        validated = mission_store.validate_mission({**mission, "id": mission_id}, require_environment=True)
        validated["id"] = mission_id

        with self._lock:
            if self._simulation is not None and self._simulation.mission_id == mission_id:
                if self._simulation.status == "running":
                    raise HTTPException(status_code=409, detail="Mission is already running.")
                if self._simulation.status == "paused":
                    raise HTTPException(status_code=409, detail="Mission is paused. Resume or reset it first.")

            self._stop_worker_locked()
            self._mission = validated
            self._environment = environment
            self._result_saved = False
            self._simulation = SearchAndRescueSimulation(validated, environment)
            self._simulation.start()
            if auto_loop and self._simulation.status == "running":
                self._spawn_worker_locked()
            return self._simulation.serialize_state()

    def pause(self) -> dict[str, Any]:
        with self._lock:
            if self._simulation is None:
                raise HTTPException(status_code=409, detail="No mission is currently loaded.")
            if self._simulation.status != "running":
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot pause mission from '{self._simulation.status}' state.",
                )
            self._simulation.status = "paused"
            self._stop_worker_locked()
            return self._simulation.serialize_state()

    def resume(self, *, auto_loop: bool = True) -> dict[str, Any]:
        with self._lock:
            if self._simulation is None:
                raise HTTPException(status_code=409, detail="No mission is currently loaded.")
            if self._simulation.status != "paused":
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot resume mission from '{self._simulation.status}' state.",
                )
            self._simulation.status = "running"
            if auto_loop:
                self._spawn_worker_locked()
            return self._simulation.serialize_state()

    def reset(self, mission_id: str | None = None) -> dict[str, Any]:
        with self._lock:
            self._stop_worker_locked()
            target_id = mission_id or (self._mission["id"] if self._mission else None)
            if not target_id:
                raise HTTPException(status_code=409, detail="No mission is currently loaded to reset.")

        # Reload fresh mission + environment outside lock before rebuilding
        mission = mission_store.get_mission(target_id)
        env_id = mission.get("environmentId") or ""
        try:
            environment = environment_store.get_environment(env_id)
        except HTTPException as exc:
            raise HTTPException(
                status_code=409,
                detail=f"Cannot reset mission '{mission['name']}': environment '{env_id}' is missing.",
            ) from exc

        with self._lock:
            self._mission = mission
            self._environment = environment
            self._result_saved = False
            self._simulation = SearchAndRescueSimulation(mission, environment)
            return self._simulation.serialize_state()

    def step(self, dt: float = 0.1) -> dict[str, Any]:
        result_to_save: tuple[str, dict[str, Any]] | None = None
        with self._lock:
            if self._simulation is None:
                raise HTTPException(status_code=409, detail="No mission is currently loaded.")
            if self._simulation.status != "running":
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot step mission from '{self._simulation.status}' state.",
                )
            self._simulation.step(dt)
            if self._simulation.status == "completed" and not self._result_saved:
                res = self._simulation.build_result()
                if res is not None:
                    result_to_save = (self._simulation.mission_id, res)
                    self._result_saved = True
            state = self._simulation.serialize_state()
        if result_to_save is not None:
            mission_store.save_mission_result(result_to_save[0], result_to_save[1])
        return state

    def get_state(self) -> dict[str, Any]:
        with self._lock:
            if self._simulation is None:
                return {
                    "missionId": None,
                    "missionName": None,
                    "status": "idle",
                    "error": None,
                    "navigationNote": None,
                    "metrics": {
                        "elapsedTime": 0.0,
                        "stepCount": 0,
                        "totalDrones": 0,
                        "activeDrones": 0,
                        "completedDrones": 0,
                        "totalZones": 0,
                        "completedZones": 0,
                        "targetsDetected": 0,
                        "totalTargets": 0,
                        "overallCoverage": 0.0,
                        "missionProgress": 0.0,
                    },
                    "drones": [],
                    "zones": [],
                    "targets": [],
                    "events": [],
                }
            return self._simulation.serialize_state()

    def get_results(self) -> dict[str, Any]:
        with self._lock:
            if self._simulation is None:
                raise HTTPException(status_code=404, detail="No mission execution results available.")
            result = self._simulation.build_result()
            if result is None:
                raise HTTPException(
                    status_code=409,
                    detail=f"Mission results are not available while status is '{self._simulation.status}'.",
                )
            return result
