"""Unit and integration tests for Warehouse Lab Reinforcement Learning and Benchmarking."""

from __future__ import annotations

from pathlib import Path
import sys

from fastapi.testclient import TestClient
from gymnasium.utils.env_checker import check_env
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.rl.benchmark import run_benchmark_suite
from app.rl.env import ACTION_LIST, OBS_DIM, WarehouseRLEnv
from app.rl.ppo import PPOConfig, PPOTrainer, RLPolicyRunner, evaluate_policy, load_checkpoint
from app.rl.service import RLService, get_rl_service
from app.simulation.session import SimulationSession


@pytest.fixture
def client():
    return TestClient(app)


def test_gymnasium_env_passes_check_env_and_respects_spaces():
    env = WarehouseRLEnv(scenario_name="simple_warehouse", max_steps=40, seed=7)
    check_env(env)

    obs, info = env.reset(seed=7)
    assert obs.shape == (OBS_DIM,)
    assert obs.dtype == np.float32
    assert np.all(obs >= -1.0) and np.all(obs <= 1.0)
    assert env.action_space.n == 5
    assert info["total_agents"] == 2


def test_multi_agent_step_enforces_safety_and_computes_rewards():
    env = WarehouseRLEnv(scenario_name="narrow_corridor", max_steps=20, seed=11)
    env.reset(seed=11)

    for _ in range(20):
        obs_dict = env.get_all_observations()
        assert set(obs_dict) == {"robot_1", "robot_2"}
        actions = {"robot_1": 1, "robot_2": 0}  # DOWN vs UP toward each other
        next_obs, rewards, terminated, truncated, info = env.step_multi(actions)

        positions = [(a.position.x, a.position.y) for a in env.state.agents]
        assert len(positions) == len(set(positions))
        obstacle_cells = {(o.position.x, o.position.y) for o in env.state.obstacles}
        assert not obstacle_cells.intersection(positions)
        assert set(rewards) == {"robot_1", "robot_2"}
        assert all(np.isfinite(val) for val in rewards.values())
        assert set(next_obs) == {"robot_1", "robot_2"}
        if terminated or truncated:
            break


def test_ppo_training_checkpoint_evaluation_and_session_playback(tmp_path):
    cfg = PPOConfig(
        model_name="test_ppo_ckpt",
        scenario_name="simple_warehouse",
        total_episodes=15,
        max_steps_per_episode=40,
        rollout_min_transitions=64,
        minibatch_size=32,
        ppo_epochs=2,
        save_interval=10,
        checkpoint_dir=str(tmp_path),
        seed=42,
    )
    trainer = PPOTrainer(cfg)
    result = trainer.train()

    ckpt_path = Path(result["checkpoint_path"])
    assert ckpt_path.exists()
    assert (tmp_path / "test_ppo_ckpt.json").exists()
    assert len(result["history"]) == 15
    assert "eval_summary" in result

    loaded_model, payload = load_checkpoint(ckpt_path)
    assert payload["obs_dim"] == OBS_DIM
    eval_res = evaluate_policy(
        loaded_model, scenarios=["simple_warehouse"], episodes_per_scenario=1, max_steps=40
    )
    assert "simple_warehouse" in eval_res["scenarios"]

    # Verify RLService and SimulationSession playback with loaded checkpoint
    service = RLService(checkpoint_dir=tmp_path)
    models = service.list_models()
    assert len(models) == 1
    assert models[0]["model_id"] == "test_ppo_ckpt"

    resolved_id, runner = service.create_policy_runner("test_ppo_ckpt", max_steps=40)
    assert resolved_id == "test_ppo_ckpt"
    assert isinstance(runner, RLPolicyRunner)

    session = SimulationSession()
    session.load("simple_warehouse", strategy="full", max_steps=40)
    session._rl_runner = runner
    session.rl_model_id = resolved_id
    session.policy_mode = "rl"
    runner.reset(session.state, max_steps=40)
    session.run(10)
    serialized = session.serialize_state()
    assert serialized["strategy"] == "rl"
    assert serialized["rl_model_id"] == "test_ppo_ckpt"
    assert serialized["current_step"] > 0


def test_rl_api_endpoints_and_benchmark(client, tmp_path, monkeypatch):
    isolated_service = RLService(checkpoint_dir=tmp_path)
    monkeypatch.setattr("app.rl.router.get_rl_service", lambda: isolated_service)
    monkeypatch.setattr("app.rl.service._DEFAULT_RL_SERVICE", isolated_service)
    monkeypatch.setattr("app.rl.benchmark.get_rl_service", lambda: isolated_service)

    train_resp = client.post(
        "/api/rl/train",
        json={
            "model_name": "api_test_ppo",
            "scenario_name": "simple_warehouse",
            "total_episodes": 10,
            "max_steps_per_episode": 30,
            "sync": True,
        },
    )
    assert train_resp.status_code == 200
    assert train_resp.json()["model_id"] == "api_test_ppo"

    models_resp = client.get("/api/rl/models")
    assert models_resp.status_code == 200
    assert any(m["model_id"] == "api_test_ppo" for m in models_resp.json()["models"])

    load_resp = client.post("/api/rl/models/load", json={"model_id": "api_test_ppo"})
    assert load_resp.status_code == 200

    # Load and run live Warehouse simulation with RL strategy
    sim_load = client.post(
        "/api/scenario/load/simple_warehouse",
        json={"strategy": "rl", "rl_model_id": "api_test_ppo", "max_steps": 30},
    )
    assert sim_load.status_code == 200
    assert sim_load.json()["strategy"] == "rl"

    sim_step = client.post("/api/simulate/step")
    assert sim_step.status_code == 200
    assert sim_step.json()["current_step"] == 1

    sim_run = client.post("/api/simulate/run", json={"steps": 5})
    assert sim_run.status_code == 200
    assert sim_run.json()["current_step"] >= 2

    eval_resp = client.post(
        "/api/rl/evaluate",
        json={"model_id": "api_test_ppo", "scenarios": ["simple_warehouse"], "max_steps": 30},
    )
    assert eval_resp.status_code == 200
    assert eval_resp.json()["model_id"] == "api_test_ppo"

    compare_resp = client.post(
        "/api/experiment/compare",
        json={"scenario_name": "simple_warehouse", "max_steps": 30, "include_rl": True, "rl_model_id": "api_test_ppo"},
    )
    assert compare_resp.status_code == 200
    assert "rl" in compare_resp.json()

    bench_resp = client.post(
        "/api/rl/benchmark",
        json={
            "layouts": ["simple_warehouse", "head_on_bottleneck"],
            "unseen_seeds": [101],
            "max_steps": 30,
            "rl_model_id": "api_test_ppo",
        },
    )
    assert bench_resp.status_code == 200
    bench = bench_resp.json()
    assert set(bench["strategies"]) == {"astar", "priority", "reservation", "deadlock", "full", "rl"}
    assert "unseen_seed_101" in bench["layouts"]
    rl_row = bench["by_layout"]["simple_warehouse"]["rl"]
    for key in (
        "task_completion_rate",
        "makespan",
        "total_path_cost",
        "collision_count",
        "deadlock_frequency",
        "average_waiting_time",
        "throughput",
    ):
        assert key in rl_row


def test_new_deadlock_showcase_scenarios_benchmark_metrics(tmp_path):
    cfg = PPOConfig(
        model_name="bench_ppo",
        scenario_name="simple_warehouse",
        total_episodes=8,
        max_steps_per_episode=25,
        rollout_min_transitions=32,
        minibatch_size=16,
        ppo_epochs=1,
        checkpoint_dir=str(tmp_path),
    )
    PPOTrainer(cfg).train()
    service = RLService(checkpoint_dir=tmp_path)

    bench = run_benchmark_suite(
        layouts=["head_on_bottleneck", "four_way_intersection", "double_bay_corridor"],
        unseen_seeds=[777],
        max_steps=40,
        rl_model_id="bench_ppo",
        rl_service=service,
    )
    assert len(bench["layouts"]) == 4
    assert len(bench["rows"]) == 24
    assert set(bench["summary_by_strategy"]) == {"astar", "priority", "reservation", "deadlock", "full", "rl"}
