"""Isolated interactive Live Learning session manager for Hospitality PPO."""

from __future__ import annotations

import threading
import time
from typing import Any, Optional
import uuid

import numpy as np
import torch
from torch.distributions import Categorical

from app.hospitality.rl.actions import (
    DEFER_ACTION_IDX,
    count_feasible_pairs,
    decode_action,
)
from app.hospitality.rl.env import HospitalityRLEnv
from app.hospitality.rl.observations import CRITIC_OBS_DIM, OBS_DIM
from app.hospitality.rl.policy import load_hospitality_checkpoint
from app.hospitality.scenario_loader import all_hospitality_scenario_ids
from app.rl.ppo import ActorCritic

TERMINAL_STATUSES = ("completed", "max_steps_reached", "deadlocked")
CURRICULUM_SCENARIO_ALIASES = (
    "protocol_b_train",
    "protocol_b_val",
    "protocol_b_test",
    "all_maps",
    "mixed",
    "mixed_randomized",
)

GLOBAL_FEATURE_NAMES: tuple[str, ...] = (
    "step_progress",
    "remaining_steps_ratio",
    "micro_step_ratio",
    "idle_agent_ratio",
    "waiting_agent_ratio",
    "deadlock_cycle_ratio",
    "wait_for_edge_ratio",
    "proximity_congestion",
    "hotspot_density",
    "passing_bay_count_norm",
    "passing_bay_occupancy",
    "released_completion_ratio",
    "released_pending_norm",
    "released_in_flight_norm",
    "max_pending_age_norm",
    "min_effective_priority_norm",
    "yield_active_flag",
    "request_overflow_flag",
)


def validate_hospitality_scenario_name(scenario_name: str) -> str:
    """Validate that *scenario_name* is a known Hospitality map or curriculum split."""
    cleaned = str(scenario_name or "").strip()
    valid = set(all_hospitality_scenario_ids()) | set(CURRICULUM_SCENARIO_ALIASES)
    if cleaned not in valid:
        raise ValueError(
            f"Unknown Hospitality scenario '{scenario_name}'. "
            f"Supported: {sorted(valid)}"
        )
    return cleaned


def _describe_action(
    act_idx: int,
    env: HospitalityRLEnv,
    slot_reqs: list[Any],
) -> dict[str, Any]:
    if act_idx == DEFER_ACTION_IDX:
        return {
            "index": int(act_idx),
            "type": "defer",
            "label": "DEFER (Advance simulation 1 step)",
            "agent_id": None,
            "request_id": None,
        }
    a_slot, r_slot = decode_action(act_idx)
    agent = (
        env.state.agents[a_slot]
        if a_slot is not None and a_slot < len(env.state.agents)
        else None
    )
    req = (
        slot_reqs[r_slot]
        if r_slot is not None and r_slot < len(slot_reqs)
        else None
    )
    agent_id = agent.id if agent is not None else f"slot_{a_slot}"
    req_id = req.id if req is not None else f"slot_{r_slot}"
    req_label = f" ({req.label})" if req is not None else ""
    return {
        "index": int(act_idx),
        "type": "assign",
        "label": f"Assign {agent_id} → {req_id}{req_label}",
        "agent_id": agent_id,
        "request_id": req_id,
    }


def _summarize_observation(obs: np.ndarray, critic_obs: np.ndarray) -> dict[str, Any]:
    global_slice = obs[-len(GLOBAL_FEATURE_NAMES) :]
    global_features = {
        name: round(float(global_slice[idx]), 4)
        for idx, name in enumerate(GLOBAL_FEATURE_NAMES)
    }
    return {
        "actor_dim": int(obs.shape[0]),
        "critic_dim": int(critic_obs.shape[0]),
        "min": round(float(np.min(obs)), 4),
        "max": round(float(np.max(obs)), 4),
        "mean": round(float(np.mean(obs)), 4),
        "nonzero_count": int(np.count_nonzero(obs)),
        "global_features": global_features,
    }


class HospitalityLiveSession:
    """Isolated per-session Hospitality PPO inference and environment state."""

    def __init__(
        self,
        *,
        session_id: str,
        model_id: str,
        model: ActorCritic,
        scenario_name: str,
        max_steps: int = 120,
        seed: int = 0,
        deterministic: bool = True,
        dynamic_requests: bool = False,
    ) -> None:
        self.session_id = session_id
        self.model_id = model_id
        self.model = model
        self.model.eval()
        self.scenario_name = validate_hospitality_scenario_name(scenario_name)
        self.max_steps = int(max_steps)
        self.seed = int(seed)
        self.deterministic = bool(deterministic)
        self.dynamic_requests = bool(dynamic_requests)

        self._lock = threading.Lock()
        self.created_at = time.time()
        self.last_accessed_at = self.created_at
        self.episode_number = 1
        self.decision_step = 0
        self.status = "ready"
        self.last_action: Optional[dict[str, Any]] = None
        self.last_reward: Optional[float] = None
        self.last_reward_components: dict[str, float] = {}
        self.station_active_slots: dict[str, int] = {}
        self.station_observed_steps = 0

        self.env = HospitalityRLEnv(
            scenario_name=self.scenario_name,
            max_steps=self.max_steps,
            dynamic_requests=self.dynamic_requests,
            randomize_demand=False,
            seed=self.seed,
            auto_fast_forward=False,
        )
        obs, info = self.env.reset(seed=self.seed)
        self._current_obs = obs
        self._current_info = info
        self._terminated = False
        self._truncated = False
        self._init_station_trackers()

    def _init_station_trackers(self) -> None:
        self.station_active_slots = {s.id: 0 for s in self.env.state.stations}
        self.station_observed_steps = 0

    @property
    def device(self) -> torch.device:
        try:
            return next(self.model.parameters()).device
        except StopIteration:
            return torch.device("cpu")

    def _station_utilization_snapshot(self) -> dict[str, Any]:
        stations_out: list[dict[str, Any]] = []
        instant_ratios: list[float] = []
        cum_ratios: list[float] = []
        for st in self.env.state.stations:
            active_cnt = len(st.active_agent_ids)
            cap = max(int(st.capacity), 1)
            inst_pct = round((active_cnt / float(cap)) * 100.0, 1)
            instant_ratios.append(inst_pct)
            if self.station_observed_steps > 0:
                cum_pct = round(
                    (self.station_active_slots.get(st.id, 0) / float(cap * self.station_observed_steps)) * 100.0,
                    1,
                )
            else:
                cum_pct = 0.0
            cum_ratios.append(cum_pct)
            stations_out.append(
                {
                    "id": st.id,
                    "code": st.code,
                    "name": st.name,
                    "capacity": st.capacity,
                    "active_count": active_cnt,
                    "active_agent_ids": list(st.active_agent_ids),
                    "queued_count": len(st.queue_agent_ids),
                    "queue_agent_ids": list(st.queue_agent_ids),
                    "total_served": st.total_served,
                    "instant_utilization_pct": inst_pct,
                    "cumulative_utilization_pct": cum_pct,
                }
            )
        return {
            "stations": stations_out,
            "avg_instant_utilization_pct": round(sum(instant_ratios) / len(instant_ratios), 1)
            if instant_ratios
            else 0.0,
            "avg_cumulative_utilization_pct": round(sum(cum_ratios) / len(cum_ratios), 1)
            if cum_ratios
            else 0.0,
            "observed_sim_steps": self.station_observed_steps,
        }

    def snapshot(self) -> dict[str, Any]:
        st = self.env.state
        m = st.metrics
        obs_summary = _summarize_observation(
            self._current_obs,
            self._current_info["critic_obs"],
        )
        return {
            "session_id": self.session_id,
            "domain": "hospitality",
            "model_id": self.model_id,
            "scenario_name": self.scenario_name,
            "active_scenario": self.env.active_scenario,
            "deterministic": self.deterministic,
            "dynamic_requests": self.dynamic_requests,
            "episode_number": self.episode_number,
            "decision_step": self.decision_step,
            "status": self.status,
            "terminated": self._terminated,
            "truncated": self._truncated,
            "current_step": st.current_step,
            "max_steps": st.max_steps,
            "micro_step": int(self._current_info.get("micro_step", 0)),
            "feasible_pairs": int(self._current_info.get("feasible_pairs", 0)),
            "selected_action": self.last_action,
            "reward": self.last_reward,
            "cumulative_reward": round(float(self.env._episode_reward), 4),
            "reward_components": dict(self.last_reward_components),
            "episode_reward_components": {
                k: round(float(v), 4)
                for k, v in self.env.reward_calc.episode_components.items()
            },
            "observation_summary": obs_summary,
            "station_utilization": self._station_utilization_snapshot(),
            "deadlock_info": {
                "deadlock_cycle_ids": list(st.deadlock_cycle_ids),
                "wait_for_edges": [e.model_dump(mode="json") for e in st.wait_for_edges],
                "yield_action": st.yield_action.model_dump(mode="json") if st.yield_action else None,
                "deadlocks_detected": m.deadlocks_detected,
                "deadlock_incidents": m.deadlock_incidents,
                "deadlock_steps": m.deadlock_steps,
                "recovery_attempts": m.recovery_attempts,
                "successful_recoveries": m.successful_recoveries,
            },
            "state": st.model_dump(mode="json"),
        }

    def get_snapshot(self) -> dict[str, Any]:
        with self._lock:
            self.last_accessed_at = time.time()
            return self.snapshot()

    def step(
        self,
        *,
        allow_when_paused: bool = False,
        keep_paused: bool = False,
    ) -> dict[str, Any]:
        with self._lock:
            self.last_accessed_at = time.time()
            if self.status in TERMINAL_STATUSES:
                return self.snapshot()
            if self.status == "paused" and not allow_when_paused:
                return self.snapshot()

            obs = self._current_obs
            cobs = self._current_info["critic_obs"]
            mask = self._current_info["action_mask"]
            slot_reqs = self.env.obs_builder.get_slot_requests(self.env.state)

            dev = self.device
            obs_t = torch.tensor(obs, dtype=torch.float32, device=dev).unsqueeze(0)
            cobs_t = torch.tensor(cobs, dtype=torch.float32, device=dev).unsqueeze(0)
            mask_t = torch.tensor(mask, dtype=torch.bool, device=dev).unsqueeze(0)

            with torch.no_grad():
                logits = self.model.actor(obs_t).masked_fill(~mask_t, -1e9)
                probs = torch.softmax(logits, dim=-1)
                value_est = float(self.model.get_value(obs_t, cobs_t).item())
                if self.deterministic:
                    act_idx = int(torch.argmax(logits, dim=-1).item())
                else:
                    act_idx = int(Categorical(logits=logits).sample().item())

            probs_np = probs.squeeze(0).detach().cpu().numpy()
            valid_indices = [int(i) for i in np.flatnonzero(mask)]
            valid_indices.sort(key=lambda idx: float(probs_np[idx]), reverse=True)
            top_candidates = [
                {
                    **_describe_action(idx, self.env, slot_reqs),
                    "probability": round(float(probs_np[idx]), 4),
                }
                for idx in valid_indices[:3]
            ]
            chosen_meta = _describe_action(act_idx, self.env, slot_reqs)
            chosen_meta["probability"] = round(float(probs_np[act_idx]), 4)
            chosen_meta["value_estimate"] = round(value_est, 4)
            chosen_meta["feasible_pairs"] = count_feasible_pairs(mask)
            chosen_meta["top_candidates"] = top_candidates

            prev_sim_step = self.env.state.current_step
            next_obs, reward, terminated, truncated, next_info = self.env.step(act_idx)
            if self.env.state.current_step > prev_sim_step:
                self.station_observed_steps += 1
                for st in self.env.state.stations:
                    self.station_active_slots[st.id] = (
                        self.station_active_slots.get(st.id, 0) + len(st.active_agent_ids)
                    )

            self.decision_step += 1
            self._current_obs = next_obs
            self._current_info = next_info
            self._terminated = bool(terminated)
            self._truncated = bool(truncated)
            self.last_action = chosen_meta
            self.last_reward = round(float(reward), 4)
            self.last_reward_components = {
                k: round(float(v), 4)
                for k, v in (next_info.get("reward_components") or {}).items()
            }

            if self._terminated or self._truncated:
                self.status = self.env.state.status
            elif keep_paused:
                self.status = "paused"
            else:
                self.status = "running"

            return self.snapshot()

    def pause(self) -> dict[str, Any]:
        with self._lock:
            self.last_accessed_at = time.time()
            if self.status in ("ready", "running"):
                self.status = "paused"
            return self.snapshot()

    def resume(self) -> dict[str, Any]:
        with self._lock:
            self.last_accessed_at = time.time()
            if self.status == "paused":
                self.status = "running"
            return self.snapshot()

    def reset(
        self,
        *,
        seed: Optional[int] = None,
        scenario_name: Optional[str] = None,
        model_id: Optional[str] = None,
        model: Optional[ActorCritic] = None,
        max_steps: Optional[int] = None,
        deterministic: Optional[bool] = None,
        dynamic_requests: Optional[bool] = None,
    ) -> dict[str, Any]:
        with self._lock:
            self.last_accessed_at = time.time()
            if scenario_name is not None:
                self.scenario_name = validate_hospitality_scenario_name(scenario_name)
                self.env.scenario_name = self.scenario_name
            if max_steps is not None:
                self.max_steps = int(max_steps)
                self.env.max_steps = self.max_steps
            if seed is not None:
                self.seed = int(seed)
            if deterministic is not None:
                self.deterministic = bool(deterministic)
            if dynamic_requests is not None:
                self.dynamic_requests = bool(dynamic_requests)
                self.env.dynamic_requests = self.dynamic_requests
            if model is not None and model_id is not None:
                self.model = model
                self.model.eval()
                self.model_id = model_id

            obs, info = self.env.reset(seed=self.seed)
            self._current_obs = obs
            self._current_info = info
            self._terminated = False
            self._truncated = False
            self.episode_number += 1
            self.decision_step = 0
            self.status = "ready"
            self.last_action = None
            self.last_reward = None
            self.last_reward_components = {}
            self._init_station_trackers()
            return self.snapshot()

    def close(self) -> None:
        with self._lock:
            self.env.close()


class HospitalityLiveSessionManager:
    """Thread-safe registry for isolated Hospitality Live Learning sessions."""

    def __init__(self, ttl_seconds: float = 1800.0, max_sessions: int = 32) -> None:
        self.ttl_seconds = float(ttl_seconds)
        self.max_sessions = int(max_sessions)
        self._lock = threading.Lock()
        self._sessions: dict[str, HospitalityLiveSession] = {}

    def _prune_stale_locked(self, now: float) -> None:
        expired_ids = [
            sid
            for sid, sess in self._sessions.items()
            if (now - sess.last_accessed_at) > self.ttl_seconds
        ]
        for sid in expired_ids:
            sess = self._sessions.pop(sid, None)
            if sess is not None:
                sess.close()

        while len(self._sessions) >= self.max_sessions:
            oldest_sid = min(
                self._sessions,
                key=lambda sid: self._sessions[sid].last_accessed_at,
            )
            sess = self._sessions.pop(oldest_sid, None)
            if sess is not None:
                sess.close()

    def _load_isolated_model(
        self,
        rl_service: Any,
        model_id: Optional[str],
    ) -> tuple[str, ActorCritic]:
        ckpt_path = rl_service.resolve_model_path(model_id)
        try:
            model, _payload = load_hospitality_checkpoint(ckpt_path)
        except Exception as exc:
            raise ValueError(
                f"Hospitality RL model '{model_id or ckpt_path.stem}' is invalid or incompatible: {exc}"
            ) from exc
        if model.obs_dim != OBS_DIM or model.critic_obs_dim != CRITIC_OBS_DIM:
            raise ValueError("Incompatible Hospitality PPO checkpoint dimensions")
        return ckpt_path.stem, model

    def create_session(
        self,
        *,
        rl_service: Any,
        scenario_name: str = "bistro_narrow_aisle",
        model_id: Optional[str] = None,
        max_steps: int = 120,
        seed: int = 0,
        deterministic: bool = True,
        dynamic_requests: bool = False,
    ) -> HospitalityLiveSession:
        resolved_scenario = validate_hospitality_scenario_name(scenario_name)
        resolved_model_id, isolated_model = self._load_isolated_model(rl_service, model_id)
        session_id = uuid.uuid4().hex
        session = HospitalityLiveSession(
            session_id=session_id,
            model_id=resolved_model_id,
            model=isolated_model,
            scenario_name=resolved_scenario,
            max_steps=max_steps,
            seed=seed,
            deterministic=deterministic,
            dynamic_requests=dynamic_requests,
        )
        with self._lock:
            self._prune_stale_locked(time.time())
            self._sessions[session_id] = session
        return session

    def get_session(self, session_id: str) -> HospitalityLiveSession:
        with self._lock:
            self._prune_stale_locked(time.time())
            session = self._sessions.get(session_id)
            if session is None:
                raise KeyError(f"Live learning session '{session_id}' not found")
            return session

    def reset_session(
        self,
        session_id: str,
        *,
        rl_service: Any,
        seed: Optional[int] = None,
        scenario_name: Optional[str] = None,
        model_id: Optional[str] = None,
        max_steps: Optional[int] = None,
        deterministic: Optional[bool] = None,
        dynamic_requests: Optional[bool] = None,
    ) -> dict[str, Any]:
        session = self.get_session(session_id)
        new_model_id: Optional[str] = None
        new_model: Optional[ActorCritic] = None
        if model_id is not None and model_id != session.model_id:
            new_model_id, new_model = self._load_isolated_model(rl_service, model_id)
        return session.reset(
            seed=seed,
            scenario_name=scenario_name,
            model_id=new_model_id,
            model=new_model,
            max_steps=max_steps,
            deterministic=deterministic,
            dynamic_requests=dynamic_requests,
        )

    def delete_session(self, session_id: str) -> None:
        with self._lock:
            session = self._sessions.pop(session_id, None)
        if session is None:
            raise KeyError(f"Live learning session '{session_id}' not found")
        session.close()

    def list_sessions(self) -> list[dict[str, Any]]:
        with self._lock:
            self._prune_stale_locked(time.time())
            sessions = list(self._sessions.values())
        return [
            {
                "session_id": s.session_id,
                "model_id": s.model_id,
                "scenario_name": s.scenario_name,
                "episode_number": s.episode_number,
                "decision_step": s.decision_step,
                "status": s.status,
                "current_step": s.env.state.current_step,
            }
            for s in sessions
        ]

    def clear_all(self) -> None:
        with self._lock:
            sessions = list(self._sessions.values())
            self._sessions.clear()
        for sess in sessions:
            sess.close()


_DEFAULT_LIVE_SESSION_MANAGER = HospitalityLiveSessionManager()


def get_hospitality_live_manager() -> HospitalityLiveSessionManager:
    return _DEFAULT_LIVE_SESSION_MANAGER
