"""Comprehensive tests for Drone Lab Simulation, PPO RL, Experiments, and Analytics."""

from __future__ import annotations

import sys
import time
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, r"C:\Users\kumar\OneDrive\Desktop\NVIDIA\deadlock-lab\backend")

from app.drone.experiments import router as drone_exp_router
from app.drone.experiments.analytics import compare_experiments
from app.drone.experiments.schemas import CreateExperimentRequest, ShowRewardConfig
from app.drone.experiments.service import DroneExperimentService
from app.drone.experiments.storage import DroneExperimentStore
from app.drone.rl.ppo import (
    DronePPOConfig,
    DronePPOTrainer,
    load_drone_checkpoint,
    run_single_drone_episode,
)
from app.drone.services import environment_store, mission_store
from app.drone.simulation.mission_engine import (
    MISSION_ACTION_DIM,
    MISSION_CRITIC_OBS_DIM,
    MISSION_OBS_DIM,
    MissionExperimentSimulation,
)
from app.drone.simulation.show_engine import (
    SHOW_ACTION_DIM,
    SHOW_CRITIC_OBS_DIM,
    SHOW_OBS_DIM,
    DroneShowSimulation,
)
from app.main import app


def _sample_environment(env_id: str = "env_test_1") -> dict:
    return {
        "id": env_id,
        "name": "Test Airspace",
        "ground": {"width": 100, "depth": 100, "maxAltitude": 80, "type": "grid-only"},
        "boundaryVisible": True,
        "gridVisible": True,
        "groups": [],
        "objects": [
            {
                "id": "obs_box_1",
                "name": "Central Tower",
                "type": "building",
                "category": "obstacle",
                "position": {"x": 0, "y": 5, "z": 0},
                "rotation": {"x": 0, "y": 0, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 8, "height": 18, "depth": 8},
                "visible": True,
            },
            {
                "id": "nfz_1",
                "name": "No-Fly Zone",
                "type": "no-fly-zone",
                "category": "restricted",
                "position": {"x": -25, "y": 0.1, "z": -20},
                "rotation": {"x": 0, "y": 0, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 12, "height": 0.2, "depth": 12},
                "visible": True,
            },
            {
                "id": "spawn_1",
                "name": "Spawn Pad A",
                "type": "spawn-point",
                "category": "spawn",
                "position": {"x": -20, "y": 1, "z": 28},
                "rotation": {"x": 0, "y": 0, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 2, "height": 2, "depth": 2},
                "visible": True,
            },
        ],
        "obstacles": ["obs_box_1"],
        "restrictedZones": ["nfz_1"],
        "spawnPoints": ["spawn_1"],
    }


def _sample_show(show_id: str = "show_test_1", count: int = 4) -> dict:
    return {
        "id": show_id,
        "name": "Test Formation Show",
        "description": "Two-formation show",
        "formations": [
            {
                "id": "f1",
                "name": "Line",
                "type": "line",
                "count": count,
                "spacing": 4,
                "altitude": 12,
                "scale": 1,
                "rotation": {"x": 0, "y": 0, "z": 0},
                "position": {"x": 14, "y": 0, "z": 14},
                "duration": 2,
                "transition": 2,
                "overrides": {},
            },
            {
                "id": "f2",
                "name": "Circle",
                "type": "circle",
                "count": count,
                "spacing": 4,
                "altitude": 14,
                "scale": 1,
                "rotation": {"x": 0, "y": 0, "z": 0},
                "position": {"x": 14, "y": 0, "z": -14},
                "duration": 2,
                "transition": 2,
                "overrides": {},
            },
        ],
        "transitions": [
            {"fromId": "f1", "toId": "f2", "duration": 2, "holdDuration": 2},
        ],
    }


def _sample_mission(env_id: str = "env_test_1") -> dict:
    return {
        "name": "Test Rescue Op",
        "type": "Search & Rescue",
        "description": "Rescue mission",
        "objective": "Sweep two zones",
        "environmentId": env_id,
        "drones": [
            {"id": "DR-01", "role": "Search Lead", "startPosition": {"x": -30, "y": 10, "z": 24}},
            {"id": "DR-02", "role": "Search Support", "startPosition": {"x": 0, "y": 10, "z": 28}},
            {"id": "DR-03", "role": "Relay / Mapping", "startPosition": {"x": 30, "y": 10, "z": 24}},
        ],
        "zones": [
            {
                "id": "zone-a",
                "name": "Alpha",
                "position": {"x": -18, "y": 0, "z": 12},
                "width": 12,
                "depth": 10,
                "priority": 5,
                "assignedDroneId": "DR-01",
                "enabled": True,
            },
            {
                "id": "zone-b",
                "name": "Beta",
                "position": {"x": 20, "y": 0, "z": 10},
                "width": 12,
                "depth": 10,
                "priority": 4,
                "assignedDroneId": "DR-02",
                "enabled": True,
            },
        ],
        "settings": {
            "flightAltitude": 10,
            "cruiseSpeed": 12,
            "searchSpeed": 8,
            "minSeparation": 2.5,
            "seed": 11,
            "targetCount": 2,
            "returnHomeOnComplete": False,
        },
    }


def _setup_env(tmp_path: Path, monkeypatch):
    import json

    env_path = tmp_path / "environments.json"
    mission_path = tmp_path / "missions.json"
    shows_path = tmp_path / "drone_shows.json"
    exp_path = tmp_path / "drone_experiments.json"
    ckpt_dir = tmp_path / "drone_rl_checkpoints"

    monkeypatch.setattr(environment_store, "_ENVIRONMENTS_PATH", env_path)
    monkeypatch.setattr(mission_store, "_MISSIONS_PATH", mission_path)
    monkeypatch.setattr(drone_exp_router, "get_drone_experiment_service", None, raising=False)

    from app.drone.experiments import service as svc_mod

    monkeypatch.setattr(svc_mod, "_DRONE_SHOWS_PATH", shows_path)
    shows_path.write_text(json.dumps({"show_test_1": _sample_show("show_test_1", 4)}), encoding="utf-8")

    env = environment_store.save_environment(_sample_environment("env_test_1"))
    mission = mission_store.save_mission(_sample_mission("env_test_1"))

    service = DroneExperimentService(
        store=DroneExperimentStore(exp_path),
        checkpoint_dir=ckpt_dir,
        default_step_delay=0.0,
    )
    monkeypatch.setattr(svc_mod, "_DEFAULT_SERVICE", service)
    monkeypatch.setattr(drone_exp_router, "get_drone_experiment_service", lambda: service)
    return env, mission, _sample_show("show_test_1", 4), service


def test_drone_show_simulation_baseline_deterministic_and_safe():
    env = _sample_environment()
    show = _sample_show(count=4)
    sim1 = DroneShowSimulation(show, env, seed=42, max_steps=120)
    sim2 = DroneShowSimulation(show, env, seed=42, max_steps=120)

    obs1, cobs1 = sim1.get_observations()
    assert obs1.shape == (4, SHOW_OBS_DIM)
    assert cobs1.shape == (4, SHOW_CRITIC_OBS_DIM)

    sim1.start()
    sim2.start()
    while sim1.status == "running":
        sim1.step(None)
    while sim2.status == "running":
        sim2.step(None)

    m1 = sim1.compute_metrics()
    m2 = sim2.compute_metrics()
    assert sim1.status == "completed"
    assert m1 == m2
    assert m1["transitionCompletion"] == 100.0
    assert m1["formationAccuracy"] > 50.0
    assert m1["minSeparation"] is not None and m1["minSeparation"] > 0.7

    # Adversarial action driving drones straight toward obstacle/ground must be clamped by safety layer
    sim3 = DroneShowSimulation(show, env, seed=42, max_steps=20)
    sim3.start()
    for _ in range(10):
        obs, _ = sim3.get_observations()
        assert obs.shape == (4, SHOW_OBS_DIM)
        sim3.step(np.full((4, SHOW_ACTION_DIM), -1.0))
    for i in range(4):
        x, y, z = sim3.positions[i]
        assert -50.0 <= x <= 50.0
        assert -50.0 <= z <= 50.0
        assert 0.5 <= y <= 80.0
        for vol in sim3.volumes:
            assert not vol.contains(x, y, z, margin=0.0)


def test_mission_simulation_baseline_and_safety():
    env = _sample_environment()
    mission = _sample_mission()
    sim1 = MissionExperimentSimulation(mission, env, seed=7, max_steps=180)
    sim2 = MissionExperimentSimulation(mission, env, seed=7, max_steps=180)

    obs, cobs = sim1.get_observations()
    assert obs.shape == (3, MISSION_OBS_DIM)
    assert cobs.shape == (3, MISSION_CRITIC_OBS_DIM)

    while sim1.sar.status == "running":
        sim1.step(None)
    while sim2.sar.status == "running":
        sim2.step(None)

    m1 = sim1.compute_metrics()
    m2 = sim2.compute_metrics()
    assert m1["missionSuccessRate"] == 100.0
    assert m1["completedZones"] == 2
    assert m1["targetsDetected"] == 2
    assert m1["energyConsumption"] is None  # Honest null when no power model exists
    assert m1 == m2


def test_ppo_train_continue_and_evaluate_both_tracks(tmp_path):
    env = _sample_environment()
    show = _sample_show(count=4)
    mission = _sample_mission()
    ckpt_dir = tmp_path / "ckpts"

    # 1. Train Show PPO
    show_cfg = DronePPOConfig(
        model_name="show_ppo_unit",
        track="show",
        environment_id=env["id"],
        target_id=show["id"],
        total_episodes=3,
        max_steps_per_episode=30,
        minibatch_size=16,
        ppo_epochs=2,
        checkpoint_dir=str(ckpt_dir),
        reward_config=ShowRewardConfig().model_dump(),
        device="cpu",
    )
    trainer = DronePPOTrainer(show_cfg, env, show)
    train_res = trainer.train()
    assert train_res["episodes_completed"] == 3
    ckpt_path = Path(train_res["checkpoint_path"])
    assert ckpt_path.exists()

    # Track isolation: loading as mission must fail
    with pytest.raises(ValueError, match="incompatible"):
        load_drone_checkpoint(ckpt_path, expected_track="mission")

    # 2. Continue Training from checkpoint
    cont_cfg = DronePPOConfig(
        model_name="show_ppo_unit_cont",
        track="show",
        environment_id=env["id"],
        target_id=show["id"],
        total_episodes=2,
        max_steps_per_episode=30,
        minibatch_size=16,
        ppo_epochs=2,
        checkpoint_dir=str(ckpt_dir),
        parent_model_id="show_ppo_unit",
        device="cpu",
    )
    cont_trainer = DronePPOTrainer(cont_cfg, env, show, resume_checkpoint_path=ckpt_path)
    cont_res = cont_trainer.train()
    assert cont_res["episodes_completed"] == 5  # 3 prior + 2 continued

    # 3. Train Mission PPO & Evaluate without weight updates
    mission_cfg = DronePPOConfig(
        model_name="mission_ppo_unit",
        track="mission",
        environment_id=env["id"],
        target_id="mission_1",
        total_episodes=2,
        max_steps_per_episode=30,
        minibatch_size=16,
        ppo_epochs=2,
        checkpoint_dir=str(ckpt_dir),
        device="cpu",
    )
    m_trainer = DronePPOTrainer(mission_cfg, env, mission)
    m_res = m_trainer.train()
    model, _ = load_drone_checkpoint(m_res["checkpoint_path"], expected_track="mission")
    before_weights = {k: v.clone() for k, v in model.state_dict().items()}
    eval_res = run_single_drone_episode(
        track="mission",
        environment=env,
        target_record=mission,
        algorithm="ppo",
        seed=55,
        max_steps=30,
        model=model,
    )
    assert eval_res["metrics"]["stepCount"] > 0
    for k, v in model.state_dict().items():
        assert torch_equal(before_weights[k], v)


def torch_equal(a, b) -> bool:
    import torch

    return bool(torch.equal(a, b))


def _wait_for_experiment(client: TestClient, exp_id: str, timeout: float = 15.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        res = client.get(f"/api/drone-lab/experiments/{exp_id}")
        assert res.status_code == 200
        data = res.json()
        if data["status"] in ("completed", "failed", "cancelled"):
            return data
        time.sleep(0.05)
    raise AssertionError(f"Experiment {exp_id} did not finish within {timeout}s")


def test_experiment_lifecycle_persistence_and_analytics_api(tmp_path, monkeypatch):
    env, mission, show, service = _setup_env(tmp_path, monkeypatch)
    client = TestClient(app)

    # Defaults endpoint
    defaults = client.get("/api/drone-lab/defaults")
    assert defaults.status_code == 200
    assert "ppo" in defaults.json()
    assert "showRewards" in defaults.json()

    # Invalid configuration rejected (baseline cannot be training)
    bad = client.post(
        "/api/drone-lab/experiments",
        json={
            "track": "show",
            "environmentId": env["id"],
            "targetId": show["id"],
            "algorithm": "baseline",
            "mode": "training",
        },
    )
    assert bad.status_code == 422

    # 1. Create & run Show Baseline
    show_base = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "Show Baseline Run",
            "track": "show",
            "environmentId": env["id"],
            "targetId": show["id"],
            "algorithm": "baseline",
            "mode": "evaluation",
            "seed": 42,
            "evaluation": {"runs": 2, "seed": 100, "maxSteps": 60},
            "autoStart": True,
        },
    )
    assert show_base.status_code == 200
    show_base_id = show_base.json()["experimentId"]

    # Duplicate start rejected
    dup_start = client.post(f"/api/drone-lab/experiments/{show_base_id}/start")
    assert dup_start.status_code in (409,)

    show_base_done = _wait_for_experiment(client, show_base_id)
    assert show_base_done["status"] == "completed", show_base_done.get("error")
    assert len(show_base_done["evaluationRuns"]) == 2
    assert show_base_done["metrics"]["formationAccuracy"] is not None

    # 2. Create & train Show PPO (with baseline comparison)
    show_ppo = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "Show PPO Run",
            "track": "show",
            "environmentId": env["id"],
            "targetId": show["id"],
            "algorithm": "ppo",
            "mode": "training",
            "ppoMode": "train",
            "seed": 42,
            "modelName": "api_show_ppo",
            "ppo": {"episodes": 3, "maxSteps": 30, "minibatchSize": 16, "ppoEpochs": 2, "device": "cpu"},
            "evaluation": {"runs": 2, "seed": 100, "maxSteps": 60, "compareBaseline": True},
            "autoStart": True,
        },
    )
    assert show_ppo.status_code == 200
    show_ppo_done = _wait_for_experiment(client, show_ppo.json()["experimentId"], timeout=20.0)
    assert show_ppo_done["status"] == "completed", show_ppo_done.get("error")
    assert len(show_ppo_done["trainingHistory"]) == 3
    assert show_ppo_done["checkpointRef"]["modelId"] == "api_show_ppo"
    assert show_ppo_done["baselineComparison"] is not None

    # 3. Models list & Evaluate existing checkpoint
    models = client.get("/api/drone-lab/models?track=show").json()["models"]
    assert any(m["model_id"] == "api_show_ppo" for m in models)

    show_eval = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "Show PPO Eval Only",
            "track": "show",
            "environmentId": env["id"],
            "targetId": show["id"],
            "algorithm": "ppo",
            "mode": "evaluation",
            "ppoMode": "evaluate",
            "sourceModelId": "api_show_ppo",
            "evaluation": {"runs": 2, "seed": 200, "maxSteps": 40},
            "autoStart": True,
        },
    )
    assert show_eval.status_code == 200
    show_eval_done = _wait_for_experiment(client, show_eval.json()["experimentId"])
    assert show_eval_done["status"] == "completed"

    # 4. Analytics comparison: Show Baseline vs Show PPO
    comp = client.post(
        "/api/drone-lab/analytics/compare",
        json={"track": "show", "experimentIds": [show_base_id, show_ppo_done["experimentId"]]},
    )
    assert comp.status_code == 200
    comp_data = comp.json()
    assert comp_data["compatibility"]["compatible"] is True
    assert len(comp_data["metricComparison"]) > 5
    assert len(comp_data["summary"]["statements"]) >= 1

    # 5. Mission Baseline & PPO + Restart reconciliation check
    m_base = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "Mission Baseline Run",
            "track": "mission",
            "environmentId": env["id"],
            "targetId": mission["id"],
            "algorithm": "baseline",
            "mode": "evaluation",
            "evaluation": {"runs": 1, "seed": 11, "maxSteps": 160},
            "autoStart": True,
        },
    )
    assert m_base.status_code == 200
    m_base_done = _wait_for_experiment(client, m_base.json()["experimentId"])
    assert m_base_done["status"] == "completed"
    assert m_base_done["metrics"]["missionSuccessRate"] == 100.0

    # Cross-track comparison rejected
    cross = client.post(
        "/api/drone-lab/analytics/compare",
        json={"track": "mission", "experimentIds": [m_base_done["experimentId"], show_base_id]},
    )
    assert cross.status_code == 400

    # Simulate stale interrupted job across backend restart
    stale = CreateExperimentRequest(
        name="Interrupted Run",
        track="show",
        environmentId=env["id"],
        targetId=show["id"],
        algorithm="baseline",
        mode="evaluation",
    )
    stale_rec = service.create_experiment(stale)
    stale_rec["status"] = "running"
    service.store.save(stale_rec)

    restarted_service = DroneExperimentService(
        store=DroneExperimentStore(service.store.path),
        checkpoint_dir=service.checkpoint_dir,
    )
    reconciled = restarted_service.get_experiment(stale_rec["experimentId"])
    assert reconciled["status"] == "failed"
    assert "restart" in reconciled["error"].lower()


def test_all_16_formation_generators_and_pause_stop_reset_analytics(tmp_path, monkeypatch):
    from app.drone.simulation.show_formations import formation_world_positions

    all_types = [
        "line", "circle", "grid", "v", "diamond", "arrow", "sphere", "cube",
        "helix", "pyramid", "layered-rings", "double-helix", "torus",
        "starburst", "galaxy-spiral", "wave-ribbon",
    ]
    for ftype in all_types:
        pts = formation_world_positions({"id": f"f_{ftype}", "type": ftype, "count": 12, "spacing": 3, "altitude": 12})
        assert len(pts) == 12
        assert all(len(p) == 3 and all(np.isfinite(c) for c in p) for p in pts)

    env, mission, show, service = _setup_env(tmp_path, monkeypatch)
    # Use small step delay so we can pause/resume/stop cleanly
    service.default_step_delay = 0.02
    client = TestClient(app)

    # Save second environment & show for incompatibility check
    env2 = environment_store.save_environment(_sample_environment("env_test_2"))
    import json
    from app.drone.experiments import service as svc_mod

    svc_mod._DRONE_SHOWS_PATH.write_text(
        json.dumps({
            "show_test_1": _sample_show("show_test_1", 4),
            "show_test_2": _sample_show("show_test_2", 6),
        }),
        encoding="utf-8",
    )

    exp_a = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "Pausable Show Run",
            "track": "show",
            "environmentId": env["id"],
            "targetId": "show_test_1",
            "algorithm": "baseline",
            "mode": "evaluation",
            "evaluation": {"runs": 1, "seed": 10, "maxSteps": 80},
            "autoStart": True,
        },
    ).json()
    eid = exp_a["experimentId"]

    # Wait briefly until running (or completed if very fast)
    for _ in range(30):
        st = client.get(f"/api/drone-lab/experiments/{eid}/state").json()
        if st["status"] in ("running", "completed"):
            break
        time.sleep(0.02)

    if st["status"] == "running":
        p_res = client.post(f"/api/drone-lab/experiments/{eid}/pause")
        assert p_res.status_code == 200
        assert p_res.json()["status"] == "paused"
        r_res = client.post(f"/api/drone-lab/experiments/{eid}/resume")
        assert r_res.status_code == 200
        assert r_res.json()["status"] == "running"
        s_res = client.post(f"/api/drone-lab/experiments/{eid}/stop")
        assert s_res.status_code == 200
        assert s_res.json()["status"] in ("cancelled", "completed")

    # Reset and re-run without step delay
    service.default_step_delay = 0.0
    rst = client.post(f"/api/drone-lab/experiments/{eid}/reset")
    assert rst.status_code == 200
    assert rst.json()["status"] == "created"
    assert client.post(f"/api/drone-lab/experiments/{eid}/start").status_code == 200
    done_a = _wait_for_experiment(client, eid)
    assert done_a["status"] == "completed"

    # Second incompatible run (different env + fleet size 6)
    exp_b = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "Incompatible Fleet 6 Run",
            "track": "show",
            "environmentId": env2["id"],
            "targetId": "show_test_2",
            "algorithm": "baseline",
            "mode": "evaluation",
            "evaluation": {"runs": 1, "seed": 20, "maxSteps": 40},
            "autoStart": True,
        },
    ).json()
    done_b = _wait_for_experiment(client, exp_b["experimentId"])
    assert done_b["status"] == "completed"

    comp = client.post(
        "/api/drone-lab/analytics/compare",
        json={"track": "show", "experimentIds": [eid, done_b["experimentId"]]},
    )
    assert comp.status_code == 200
    cjson = comp.json()
    assert cjson["compatibility"]["compatible"] is False
    assert cjson["compatibility"]["level"] == "incompatible"
    assert any("Environment" in w or "Fleet size" in w for w in cjson["compatibility"]["warnings"])

    # SSE stream check on completed experiment returns snapshot cleanly
    with client.stream("GET", f"/api/drone-lab/experiments/{eid}/stream") as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())
        assert "data:" in body
        assert eid in body


def test_variable_count_formations_nan_resilience_and_overlapping_obstacles():
    from app.drone.simulation.physics import ObstacleVolume, enforce_multi_drone_safety, project_out_of_volumes

    # Variable drone counts across formations must never assign duplicate targets
    env = _sample_environment()
    show_var = {
        "id": "show_var",
        "name": "Variable Fleet Show",
        "formations": [
            {"id": "f1", "name": "Pair", "type": "line", "count": 2, "spacing": 4, "altitude": 10, "duration": 1.0, "transition": 2.0},
            {"id": "f2", "name": "Pentagon", "type": "circle", "count": 5, "spacing": 4, "altitude": 12, "duration": 1.0, "transition": 2.0},
        ],
        "transitions": [{"fromId": "f1", "toId": "f2", "duration": 2.0, "holdDuration": 1.0}],
    }
    sim = DroneShowSimulation(show_var, env, placement_mode="formation_start", seed=7, max_steps=60)
    assert sim.fleet_size == 5
    # All initial positions must be distinct
    for i in range(5):
        for j in range(i + 1, 5):
            assert float(np.linalg.norm(sim.positions[i] - sim.positions[j])) > 1.0

    # All targets during transition must remain distinct
    sim.start()
    while sim.status == "running":
        sim.step(None)
        for i in range(5):
            for j in range(i + 1, 5):
                assert float(np.linalg.norm(sim.targets[i] - sim.targets[j])) > 1.0
    assert sim.transitions_completed == 1

    # NaN / Inf actions must be sanitized without poisoning simulation state
    sim_nan = DroneShowSimulation(show_var, env, seed=7, max_steps=10)
    sim_nan.start()
    bad_show_act = np.full((5, SHOW_ACTION_DIM), np.nan)
    bad_show_act[0, :] = np.inf
    res_show = sim_nan.step(bad_show_act)
    assert np.all(np.isfinite(sim_nan.positions))
    assert np.all(np.isfinite(res_show["rewards"]))

    mission = _sample_mission()
    m_sim = MissionExperimentSimulation(mission, env, seed=7, max_steps=10)
    bad_m_act = np.full((3, MISSION_ACTION_DIM), np.nan)
    bad_m_act[1, :] = -np.inf
    res_m = m_sim.step(bad_m_act)
    assert np.all(np.isfinite(res_m["rewards"]))
    for did in m_sim.sar.drone_order:
        p = m_sim.sar.drones[did].position
        assert np.isfinite(p["x"]) and np.isfinite(p["y"]) and np.isfinite(p["z"])

    # Overlapping obstacle volumes + NaN velocity input must still project cleanly out of every volume
    vols = [
        ObstacleVolume("v1", "Box A", -4.0, 4.0, 0.0, 12.0, -4.0, 4.0, False),
        ObstacleVolume("v2", "Box B", 2.0, 10.0, 0.0, 12.0, -4.0, 4.0, False),
    ]
    out_p, viol = project_out_of_volumes(np.array([3.0, 5.0, 0.0]), vols, 100.0, 100.0, 60.0)
    assert viol >= 1
    assert all(not v.contains(float(out_p[0]), float(out_p[1]), float(out_p[2]), margin=0.0) for v in vols)

    pos_in = np.array([[3.0, 5.0, 0.0], [3.1, 5.0, 0.0]])
    vel_nan = np.array([[np.nan, 0.0, 1.0], [1.0, np.inf, 0.0]])
    safe_p, safe_v, _ = enforce_multi_drone_safety(pos_in, vel_nan, 0.2, 8.0, vols, 100.0, 100.0, 60.0)
    assert np.all(np.isfinite(safe_p)) and np.all(np.isfinite(safe_v))


def test_checkpoint_immutability_lifecycle_guards_and_analytics_edges(tmp_path, monkeypatch):
    env, mission, show, service = _setup_env(tmp_path, monkeypatch)
    client = TestClient(app)

    # Train PPO checkpoint
    exp_train = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "PPO Train Base",
            "track": "show",
            "environmentId": env["id"],
            "targetId": show["id"],
            "algorithm": "ppo",
            "mode": "training",
            "ppoMode": "train",
            "seed": 42,
            "modelName": "immutable_ckpt",
            "ppo": {"episodes": 2, "maxSteps": 20, "minibatchSize": 16, "ppoEpochs": 1, "clipEps": 0.2, "device": "cpu"},
            "evaluation": {"runs": 1, "seed": 100, "maxSteps": 20},
            "autoStart": True,
        },
    ).json()
    done_train = _wait_for_experiment(client, exp_train["experimentId"], timeout=20.0)
    assert done_train["status"] == "completed"

    ckpt_path = service.checkpoint_dir / "immutable_ckpt.pt"
    model_before, payload_before = load_drone_checkpoint(ckpt_path, expected_track="show")
    weights_before = {k: v.clone() for k, v in model_before.state_dict().items()}
    assert payload_before.get("optimizer_state_dict") is not None

    # Save-model-as must preserve optimizer state dict
    saved_copy = service.save_model_as("immutable_ckpt", "immutable_ckpt_copy")
    assert saved_copy["model_id"] == "immutable_ckpt_copy"
    _, copy_payload = load_drone_checkpoint(service.checkpoint_dir / "immutable_ckpt_copy.pt")
    assert copy_payload.get("optimizer_state_dict") is not None

    # Evaluate-only experiment must NOT modify checkpoint weights or wipe optimizer_state_dict
    exp_eval = client.post(
        "/api/drone-lab/experiments",
        json={
            "name": "PPO Eval Preserve",
            "track": "show",
            "environmentId": env["id"],
            "targetId": show["id"],
            "algorithm": "ppo",
            "mode": "evaluation",
            "ppoMode": "evaluate",
            "sourceModelId": "immutable_ckpt",
            "evaluation": {"runs": 1, "seed": 200, "maxSteps": 20},
            "autoStart": True,
        },
    ).json()
    done_eval = _wait_for_experiment(client, exp_eval["experimentId"], timeout=20.0)
    assert done_eval["status"] == "completed"

    model_after, payload_after = load_drone_checkpoint(ckpt_path, expected_track="show")
    assert payload_after.get("optimizer_state_dict") is not None
    for k, v in model_after.state_dict().items():
        assert torch_equal(weights_before[k], v)

    # Patching non-name fields on completed experiment must be rejected (409)
    patch_completed = client.patch(
        f"/api/drone-lab/experiments/{done_eval['experimentId']}",
        json={"seed": 999},
    )
    assert patch_completed.status_code == 409

    # Evaluating a completed experiment sets configuration.evaluation.modelId cleanly
    re_eval = client.post(
        f"/api/drone-lab/experiments/{done_eval['experimentId']}/evaluate",
        json={"runs": 1, "seed": 250, "maxSteps": 20},
    )
    assert re_eval.status_code == 200
    assert re_eval.json()["configuration"]["evaluation"]["modelId"] == "immutable_ckpt"

    # Analytics summary: higher reward without higher accuracy must emit warning note & capture clipEps diff
    rec_a = {
        "experimentId": "exp_cmp_a",
        "name": "Run A",
        "track": "show",
        "environmentId": env["id"],
        "targetId": show["id"],
        "fleetSize": 4,
        "algorithm": "ppo",
        "mode": "training",
        "placementMode": "auto",
        "seed": 1,
        "status": "completed",
        "configuration": {"ppo": {"clipEps": 0.2, "episodes": 10}, "evaluation": {"runs": 2, "seed": 10, "maxSteps": 60}},
        "rewardConfiguration": {},
        "trainingHistory": [],
        "metrics": {"formationAccuracy": 90.0, "episodeReward": 40.0, "collisionEvents": 0},
    }
    rec_b = {
        "experimentId": "exp_cmp_b",
        "name": "Run B",
        "track": "show",
        "environmentId": env["id"],
        "targetId": show["id"],
        "fleetSize": 4,
        "algorithm": "ppo",
        "mode": "training",
        "placementMode": "auto",
        "seed": 1,
        "status": "completed",
        "configuration": {"ppo": {"clipEps": 0.1, "episodes": 10}, "evaluation": {"runs": 2, "seed": 10, "maxSteps": 60}},
        "rewardConfiguration": {},
        "trainingHistory": [],
        "metrics": {"formationAccuracy": 75.0, "episodeReward": 85.0, "collisionEvents": 0},
    }
    service.store.save(rec_a)
    service.store.save(rec_b)
    comp = compare_experiments("show", ["exp_cmp_a", "exp_cmp_b"], service.store)
    assert any(d["field"] == "ppo.clipEps" for d in comp["compatibility"]["differences"])
    assert comp["summary"]["rewardVsPerformanceNote"] is not None
    assert "does not guarantee" in comp["summary"]["rewardVsPerformanceNote"].lower()

