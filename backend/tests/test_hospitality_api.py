from __future__ import annotations

import sys
from pathlib import Path
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.hospitality.router import get_hospitality_session, router as hospitality_router

try:
    from app.main import app as _full_app
    _HAS_FULL_APP = True
except ModuleNotFoundError as exc:
    if exc.name != "gymnasium":
        raise
    _HAS_FULL_APP = False
    _full_app = FastAPI(title="Hospitality Test API")
    _full_app.include_router(hospitality_router)

app = _full_app


class TestHospitalityAPI(unittest.TestCase):
    def setUp(self) -> None:
        session = get_hospitality_session()
        session.map_id = None
        session.engine = None
        session.replay = []
        self.client = TestClient(app)

    def test_list_and_get_hospitality_scenarios(self):
        res = self.client.get("/api/hospitality/scenarios")
        self.assertEqual(res.status_code, 200)
        scenarios = res.json()["scenarios"]
        self.assertEqual(len(scenarios), 5)

        detail = self.client.get("/api/hospitality/scenarios/bistro_narrow_aisle")
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.json()["facility_type"], "restaurant")

        missing = self.client.get("/api/hospitality/scenarios/missing_map")
        self.assertEqual(missing.status_code, 404)

    def test_unloaded_session_returns_409_and_warehouse_routes_remain_intact(self):
        self.assertEqual(self.client.post("/api/hospitality/simulate/step").status_code, 409)
        self.assertEqual(self.client.post("/api/hospitality/simulate/run").status_code, 409)
        self.assertEqual(self.client.post("/api/hospitality/requests", json={"priority": 1}).status_code, 409)

        # Verify Warehouse Lab endpoints remain untouched when full app dependencies are present.
        if _HAS_FULL_APP:
            wh = self.client.get("/api/scenarios")
            self.assertEqual(wh.status_code, 200)
            self.assertIn("simple_warehouse", wh.json()["scenarios"])

    def test_load_step_pause_resume_reset_and_replay_lifecycle(self):
        load_res = self.client.post(
            "/api/hospitality/scenario/load/hotel_corridor_crossing",
            json={"strategy": "full", "max_steps": 100, "seed": 7},
        )
        self.assertEqual(load_res.status_code, 200)
        loaded = load_res.json()
        self.assertEqual(loaded["map_id"], "hotel_corridor_crossing")
        self.assertEqual(loaded["facility_type"], "hotel")
        self.assertEqual(loaded["status"], "ready")
        self.assertEqual(len(loaded["passing_bays"]), 1)

        step_res = self.client.post("/api/hospitality/simulate/step")
        self.assertEqual(step_res.status_code, 200)
        self.assertEqual(step_res.json()["current_step"], 1)

        pause_res = self.client.post("/api/hospitality/simulate/pause")
        self.assertEqual(pause_res.status_code, 200)
        self.assertEqual(pause_res.json()["status"], "paused")

        # Stepping while paused does not advance simulation.
        paused_step = self.client.post("/api/hospitality/simulate/step")
        self.assertEqual(paused_step.json()["current_step"], 1)

        resume_res = self.client.post("/api/hospitality/simulate/resume")
        self.assertEqual(resume_res.status_code, 200)
        self.assertEqual(resume_res.json()["status"], "running")

        run_res = self.client.post("/api/hospitality/simulate/run")
        self.assertEqual(run_res.status_code, 200)
        finished = run_res.json()
        self.assertEqual(finished["status"], "completed")
        self.assertEqual(finished["metrics"]["requests_completed"], finished["metrics"]["total_requests"])

        replay_res = self.client.get("/api/hospitality/simulate/replay")
        self.assertEqual(replay_res.status_code, 200)
        snapshots = replay_res.json()["snapshots"]
        self.assertGreater(len(snapshots), 2)
        self.assertEqual(snapshots[0]["current_step"], 0)
        self.assertEqual(snapshots[-1]["status"], "completed")

        reset_res = self.client.post("/api/hospitality/simulate/reset")
        self.assertEqual(reset_res.status_code, 200)
        self.assertEqual(reset_res.json()["current_step"], 0)
        self.assertEqual(reset_res.json()["status"], "ready")

    def test_request_injection_validation_and_metrics_endpoint(self):
        self.client.post("/api/hospitality/scenario/load/bistro_narrow_aisle")
        bad_target = self.client.post(
            "/api/hospitality/requests",
            json={"target_id": "NOPE", "station_id": "kitchen", "priority": 1},
        )
        self.assertEqual(bad_target.status_code, 400)

        bad_strat = self.client.post(
            "/api/hospitality/scenario/load/bistro_narrow_aisle",
            json={"strategy": "bogus"},
        )
        self.assertEqual(bad_strat.status_code, 400)

        bad_steps = self.client.post("/api/hospitality/simulate/run", json={"steps": 0})
        self.assertEqual(bad_steps.status_code, 400)

        ok_req = self.client.post(
            "/api/hospitality/requests",
            json={"target_id": "T2", "station_id": "bar", "priority": 1, "label": "VIP Espresso"},
        )
        self.assertEqual(ok_req.status_code, 200)
        self.assertEqual(ok_req.json()["metrics"]["total_requests"], 5)

        run_out = self.client.post("/api/hospitality/simulate/run").json()
        self.assertEqual(run_out["status"], "completed")
        self.assertEqual(run_out["metrics"]["requests_completed"], 5)

        metrics = self.client.get("/api/hospitality/metrics").json()
        self.assertEqual(metrics["requests_completed"], 5)
        self.assertEqual(metrics["completion_rate"], 100)


if __name__ == "__main__":
    unittest.main()
