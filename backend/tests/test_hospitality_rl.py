"""Regression tests for the Hospitality RL contract."""

import numpy as np
import pytest

from app.hospitality.models import HospitalityStrategy
from app.hospitality.rl.actions import ACTION_DIM, DEFER_ACTION_IDX, decode_action
from app.hospitality.rl.env import HospitalityRLEnv
from app.hospitality.rl.observations import CRITIC_OBS_DIM, MAX_AGENTS, MAX_REQUESTS, OBS_DIM
from app.hospitality.rl.policy import load_hospitality_checkpoint


def test_hospitality_rl_space_contract_and_mask() -> None:
    env = HospitalityRLEnv(scenario_name="protocol_b_train", max_steps=8, seed=7)
    try:
        observation, info = env.reset(seed=7)
        assert observation.shape == (OBS_DIM,)
        assert env.observation_space.shape == (OBS_DIM,)
        assert env.action_space.n == ACTION_DIM == 73
        assert info["critic_obs"].shape == (CRITIC_OBS_DIM,)

        mask = info["action_mask"]
        assert mask.shape == (ACTION_DIM,)
        assert mask.dtype == np.bool_
        assert mask[DEFER_ACTION_IDX]
        for action in np.flatnonzero(mask):
            if action != DEFER_ACTION_IDX:
                agent_idx, request_idx = decode_action(int(action))
                assert agent_idx < MAX_AGENTS
                assert request_idx < MAX_REQUESTS
    finally:
        env.close()


def test_rl_engine_does_not_auto_assign_before_policy_dispatch() -> None:
    env = HospitalityRLEnv(scenario_name="protocol_b_train", max_steps=8, seed=11)
    try:
        env.reset(seed=11)
        assert env.engine.state.strategy == HospitalityStrategy.RL.value
        pending_before = [request for request in env.state.requests if request.status == "pending"]
        assert pending_before
        env.step(DEFER_ACTION_IDX)
        # The policy owns assignment; the engine may only move already assigned work.
        assert all(request.assigned_agent_id is None or request.status != "pending" for request in env.state.requests)
    finally:
        env.close()


def test_hospitality_checkpoint_is_not_warehouse_checkpoint() -> None:
    checkpoint = "experiments/hospitality_rl_checkpoints/hospitality_ppo.pt"
    model, payload = load_hospitality_checkpoint(checkpoint)
    assert model is not None
    assert payload["domain"] == "hospitality"
    assert payload["obs_dim"] == OBS_DIM
    assert payload["critic_obs_dim"] == CRITIC_OBS_DIM
    assert payload["action_dim"] == ACTION_DIM


def test_action_mask_rejects_duplicate_assignment() -> None:
    env = HospitalityRLEnv(scenario_name="protocol_b_train", max_steps=8, seed=13)
    try:
        env.reset(seed=13)
        mask = env.get_action_mask()
        valid = [int(action) for action in np.flatnonzero(mask) if int(action) != DEFER_ACTION_IDX]
        if not valid:
            pytest.skip("scenario produced no feasible assignment")
        agent_idx, request_idx = decode_action(valid[0])
        agent = env.state.agents[agent_idx]
        request = env.state.requests[request_idx]
        assert env.engine.assign_request(agent.id, request.id)
        mask_after = env.get_action_mask()
        assert not mask_after[valid[0]]
    finally:
        env.close()
