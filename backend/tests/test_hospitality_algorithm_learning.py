"""Integration tests for Hospitality Algorithm & Learning backend APIs and Live Learning."""

from __future__ import annotations

from pathlib import Path
import shutil
import sys
import time

from fastapi.testclient import TestClient
import pytest
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.hospitality.router import get_hospitality_session
from app.hospitality.rl.actions import ACTION_DIM
from app.hospitality.rl.live import HospitalityLiveSessionManager
from app.hospitality.rl.observations import CRITIC_OBS_DIM, OBS_DIM
from app.hospitality.rl.service import (
    DEFAULT_HOSPITALITY_CHECKPOINT_DIR,
    HospitalityRLService,
)
from app.main import app


@pytest.fixture
def isolated_env(tmp_path, monkeypatch):
    """Provide isolated Hospitality RL service and live session manager backed by a copy of hospitality_ppo."""
    ckpt_dir = tmp_path / "hospitality_ckpts"
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    src_pt = DEFAULT_HOSPITALITY_CHECKPOINT_DIR / "hospitality_ppo.pt"
    src_json = DEFAULT_HOSPITALITY_CHECKPOINT_DIR / "hospitality_ppo.json"
    assert src_pt.exists(), "Existing production checkpoint hospitality_ppo.pt must exist"
    shutil.copy2(src_pt, ckpt_dir / "hospitality_ppo.pt")
    if src_json.exists():
        shutil.copy2(src_json, ckpt_dir / "hospitality_ppo.json")

    service = HospitalityRLService(
        checkpoint_dir=ckpt_dir,
        results_path=tmp_path / "results.json",
    )
    live_mgr = HospitalityLiveSessionManager(ttl_seconds=60.0, max_sessions=8)

    monkeypatch.setattr("app.hospitality.rl.router.get_hospitality_rl_service", lambda: service)
    monkeypatch.setattr("app.hospitality.rl.service._DEFAULT_HOSPITALITY_RL_SERVICE", service)
    monkeypatch.setattr("app.hospitality.rl.router.get_hospitality_live_manager", lambda: live_mgr)

    client = TestClient(app)
    yield client, service, live_mgr, ckpt_dir
    live_mgr.clear_all()


def test_1_overview_and_hospitality_checkpoint_loading(isolated_env):
    client, _service, _live_mgr, _ckpt_dir = isolated_env

    ov = client.get("/api/hospitality/rl/overview")
    assert ov.status_code == 200
    body = ov.json()
    assert body["domain"] == "hospitality"
    assert body["observation_space"]["actor_dim"] == OBS_DIM == 810
    assert body["observation_space"]["critic_dim"] == CRITIC_OBS_DIM == 822
    assert body["action_space"]["dim"] == ACTION_DIM == 73
    assert len(body["reward_components"]) > 10
    assert len(body["scenarios"]) >= 5
    assert any(m["model_id"] == "hospitality_ppo" for m in body["checkpoints"])

    load_res = client.post("/api/hospitality/rl/models/load", json={"model_id": "hospitality_ppo"})
    assert load_res.status_code == 200
    assert load_res.json()["status"] == "loaded"
    assert load_res.json()["model"]["model_id"] == "hospitality_ppo"


def test_2_and_3_training_initiation_progress_and_safe_stop(isolated_env):
    client, _service, _live_mgr, ckpt_dir = isolated_env

    # Production checkpoint hospitality_ppo is protected against accidental overwrite
    protected = client.post(
        "/api/hospitality/rl/train",
        json={
            "model_name": "hospitality_ppo",
            "scenario_name": "bistro_narrow_aisle",
            "total_episodes": 5,
            "max_steps_per_episode": 20,
        },
    )
    assert protected.status_code == 400

    # Sync short training run completes cleanly and persists checkpoint + history
    sync_res = client.post(
        "/api/hospitality/rl/train",
        json={
            "model_name": "test_train_run",
            "scenario_name": "bistro_narrow_aisle",
            "total_episodes": 5,
            "max_steps_per_episode": 30,
            "rollout_min_transitions": 32,
            "minibatch_size": 16,
            "ppo_epochs": 1,
            "hidden_dim": 64,
            "sync": True,
        },
    )
    assert sync_res.status_code == 200
    data = sync_res.json()
    assert data["model_id"] == "test_train_run"
    assert data["episodes_completed"] == 5
    assert len(data["history"]) == 5
    assert (ckpt_dir / "test_train_run.pt").exists()

    # Async training initiation, progress polling, and safe stop
    async_res = client.post(
        "/api/hospitality/rl/train",
        json={
            "model_name": "test_async_stop",
            "scenario_name": "kitchen_rush_hour",
            "total_episodes": 200,
            "max_steps_per_episode": 60,
            "rollout_min_transitions": 64,
            "minibatch_size": 32,
            "ppo_epochs": 1,
            "hidden_dim": 64,
            "sync": False,
        },
    )
    assert async_res.status_code == 200
    assert async_res.json()["status"] == "running"

    # Poll briefly until at least 1 episode or stop cleanly
    deadline = time.time() + 10.0
    while time.time() < deadline:
        st = client.get("/api/hospitality/rl/train/status").json()
        if st["current_episode"] >= 1 or st["status"] != "running":
            break
        time.sleep(0.1)

    stop_res = client.post("/api/hospitality/rl/train/stop")
    assert stop_res.status_code == 200
    assert stop_res.json()["status"] in ("stopped", "completed")


def test_4_to_8_live_learning_inference_transitions_rewards_and_controls(isolated_env):
    client, _service, _live_mgr, _ckpt_dir = isolated_env

    init_res = client.post(
        "/api/hospitality/rl/live/sessions",
        json={
            "scenario_name": "bistro_narrow_aisle",
            "model_id": "hospitality_ppo",
            "max_steps": 60,
            "seed": 0,
            "deterministic": True,
        },
    )
    assert init_res.status_code == 200
    snap0 = init_res.json()
    sid = snap0["session_id"]
    assert snap0["status"] == "ready"
    assert snap0["episode_number"] == 1
    assert snap0["current_step"] == 0
    assert snap0["observation_summary"]["actor_dim"] == OBS_DIM
    assert snap0["observation_summary"]["critic_dim"] == CRITIC_OBS_DIM
    assert len(snap0["state"]["agents"]) == 2
    initial_positions = [(a["id"], a["x"], a["y"]) for a in snap0["state"]["agents"]]

    # Step through initial dispatch decisions + engine movement ticks
    snapshots = [snap0]
    for _ in range(10):
        step_res = client.post(f"/api/hospitality/rl/live/sessions/{sid}/step", json={})
        assert step_res.status_code == 200
        s = step_res.json()
        snapshots.append(s)
        assert s["selected_action"] is not None
        assert 0 <= s["selected_action"]["index"] < ACTION_DIM
        assert 0.0 <= s["selected_action"]["probability"] <= 1.0
        assert s["reward"] is not None
        assert isinstance(s["reward_components"], dict) and len(s["reward_components"]) > 0
        if s["status"] in ("completed", "max_steps_reached", "deadlocked"):
            break

    last = snapshots[-1]
    assert last["decision_step"] > 0
    assert last["current_step"] > 0
    moved_positions = [(a["id"], a["x"], a["y"]) for a in last["state"]["agents"]]
    assert moved_positions != initial_positions
    assert last["cumulative_reward"] != 0.0
    assert "stations" in last["station_utilization"]
    assert "deadlock_incidents" in last["deadlock_info"]

    # Pause blocks unforced step; explicit single-step from pause works; resume continues
    pause_res = client.post(f"/api/hospitality/rl/live/sessions/{sid}/pause")
    assert pause_res.status_code == 200
    assert pause_res.json()["status"] == "paused"
    step_at_pause = pause_res.json()["decision_step"]

    blocked = client.post(f"/api/hospitality/rl/live/sessions/{sid}/step", json={})
    assert blocked.status_code == 200
    assert blocked.json()["decision_step"] == step_at_pause

    single = client.post(
        f"/api/hospitality/rl/live/sessions/{sid}/step",
        json={"allow_when_paused": True, "keep_paused": True},
    )
    assert single.status_code == 200
    assert single.json()["decision_step"] == step_at_pause + 1
    assert single.json()["status"] == "paused"

    resume_res = client.post(f"/api/hospitality/rl/live/sessions/{sid}/resume")
    assert resume_res.status_code == 200
    assert resume_res.json()["status"] == "running"

    # Reset starts episode 2 cleanly
    reset_res = client.post(f"/api/hospitality/rl/live/sessions/{sid}/reset", json={})
    assert reset_res.status_code == 200
    reset_snap = reset_res.json()
    assert reset_snap["episode_number"] == 2
    assert reset_snap["decision_step"] == 0
    assert reset_snap["current_step"] == 0
    assert reset_snap["status"] == "ready"
    assert reset_snap["cumulative_reward"] == 0.0


def test_9_and_14_live_session_isolation_and_cleanup(isolated_env):
    client, _service, live_mgr, _ckpt_dir = isolated_env

    # Ensure independent HospitalitySimulationSession is unaffected
    hosp_sim = get_hospitality_session()
    hosp_sim.map_id = None
    hosp_sim.engine = None

    s1 = client.post(
        "/api/hospitality/rl/live/sessions",
        json={"scenario_name": "bistro_narrow_aisle", "model_id": "hospitality_ppo", "seed": 1},
    ).json()
    s2 = client.post(
        "/api/hospitality/rl/live/sessions",
        json={"scenario_name": "hotel_corridor_crossing", "model_id": "hospitality_ppo", "seed": 2},
    ).json()
    assert s1["session_id"] != s2["session_id"]
    assert s1["active_scenario"] == "bistro_narrow_aisle"
    assert s2["active_scenario"] == "hotel_corridor_crossing"

    # Step only session 1; session 2 must remain at step 0
    for _ in range(4):
        client.post(f"/api/hospitality/rl/live/sessions/{s1['session_id']}/step", json={})
    s1_now = client.get(f"/api/hospitality/rl/live/sessions/{s1['session_id']}").json()
    s2_now = client.get(f"/api/hospitality/rl/live/sessions/{s2['session_id']}").json()
    assert s1_now["decision_step"] == 4
    assert s2_now["decision_step"] == 0
    assert hosp_sim.engine is None

    # Cleanup
    del_res = client.delete(f"/api/hospitality/rl/live/sessions/{s1['session_id']}")
    assert del_res.status_code == 200
    assert client.get(f"/api/hospitality/rl/live/sessions/{s1['session_id']}").status_code == 404
    assert len(live_mgr.list_sessions()) == 1


def test_10_11_12_analytics_checkpoint_save_delete_and_evaluation(isolated_env):
    client, _service, _live_mgr, _ckpt_dir = isolated_env

    # Analytics from persisted hospitality_ppo checkpoint (400 real episodes)
    an_res = client.get("/api/hospitality/rl/analytics?model_id=hospitality_ppo&window=10")
    assert an_res.status_code == 200
    an = an_res.json()
    assert an["source"] == "checkpoint"
    assert an["model_id"] == "hospitality_ppo"
    assert len(an["history"]) == 400
    assert an["summary"]["best_reward"] is not None
    assert an["summary"]["average_reward"] is not None
    assert "moving_average_reward" in an["history"][0]

    # Save under a new name, verify list/load/delete, and verify baseline cannot be overwritten/deleted
    save_res = client.post(
        "/api/hospitality/rl/models/save",
        json={"model_name": "hospitality_ppo_copy", "source_model_id": "hospitality_ppo"},
    )
    assert save_res.status_code == 200
    assert save_res.json()["model"]["model_id"] == "hospitality_ppo_copy"

    overwrite_res = client.post(
        "/api/hospitality/rl/models/save",
        json={"model_name": "hospitality_ppo", "source_model_id": "hospitality_ppo_copy"},
    )
    assert overwrite_res.status_code == 400

    # Evaluate copied checkpoint
    eval_res = client.post(
        "/api/hospitality/rl/evaluate",
        json={
            "model_id": "hospitality_ppo_copy",
            "scenarios": ["bistro_narrow_aisle"],
            "episodes_per_scenario": 1,
            "max_steps": 60,
            "seed": 100,
        },
    )
    assert eval_res.status_code == 200
    ev = eval_res.json()
    assert ev["model_id"] == "hospitality_ppo_copy"
    assert "bistro_narrow_aisle" in ev["scenarios"]
    assert ev["overall"]["avg_completion_rate"] == 100.0

    # Delete copied checkpoint
    del_copy = client.delete("/api/hospitality/rl/models/hospitality_ppo_copy")
    assert del_copy.status_code == 200


def test_13_invalid_checkpoint_and_invalid_parameter_handling(isolated_env):
    client, _service, _live_mgr, ckpt_dir = isolated_env

    # Write a fake Warehouse-domain / incompatible checkpoint file
    bad_ckpt = ckpt_dir / "warehouse_wrong.pt"
    torch.save(
        {
            "domain": "warehouse",
            "schema_version": "1.0",
            "obs_dim": 251,
            "critic_obs_dim": 259,
            "action_dim": 5,
            "model_state_dict": {},
        },
        bad_ckpt,
    )

    assert client.post("/api/hospitality/rl/models/load", json={"model_id": "warehouse_wrong"}).status_code == 422
    assert (
        client.post(
            "/api/hospitality/rl/live/sessions",
            json={"scenario_name": "bistro_narrow_aisle", "model_id": "warehouse_wrong"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/hospitality/rl/live/sessions",
            json={"scenario_name": "nonexistent_map", "model_id": "hospitality_ppo"},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/hospitality/rl/train",
            json={"model_name": "bad_scen_run", "scenario_name": "nonexistent_map", "total_episodes": 5},
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/hospitality/rl/train",
            json={"model_name": "bad_ep_run", "scenario_name": "bistro_narrow_aisle", "total_episodes": 2},
        ).status_code
        == 422
    )
    assert client.get("/api/hospitality/rl/live/sessions/does_not_exist").status_code == 404
    assert (
        client.post(
            "/api/hospitality/rl/evaluate",
            json={"model_id": "hospitality_ppo", "scenarios": ["nonexistent_map"]},
        ).status_code
        == 422
    )
