"""Gymnasium environment wrapping ``HospitalityEngine`` for coordinated request dispatch."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional

import gymnasium as gym
from gymnasium import spaces
import numpy as np

from app.hospitality.engine import HospitalityEngine
from app.hospitality.models import HospitalityState, HospitalityStrategy
from app.hospitality.rl.actions import (
    ACTION_DIM,
    DEFER_ACTION_IDX,
    build_action_mask,
    count_feasible_pairs,
    decode_action,
)
from app.hospitality.rl.observations import (
    CRITIC_OBS_DIM,
    MAX_AGENTS,
    OBS_DIM,
    HospitalityObservationBuilder,
)
from app.hospitality.rl.rewards import HospitalityRewardCalculator, RewardWeights
from app.hospitality.scenario_loader import build_hospitality_state

PREDEFINED_SCENARIOS: tuple[str, ...] = (
    "bistro_narrow_aisle",
    "busy_dining_hall",
    "kitchen_rush_hour",
    "hotel_corridor_crossing",
    "grand_hotel_atrium",
)

PROTOCOL_B_TRAIN_SCENARIOS: tuple[str, ...] = (
    "bistro_narrow_aisle",
    "busy_dining_hall",
    "kitchen_rush_hour",
)
PROTOCOL_B_VAL_SCENARIOS: tuple[str, ...] = ("hotel_corridor_crossing",)
PROTOCOL_B_TEST_SCENARIOS: tuple[str, ...] = ("grand_hotel_atrium",)


@dataclass
class ScheduledInjection:
    """Deterministic arrival event injected via ``HospitalityEngine.inject_request()``."""

    trigger_step: int
    target_id: str
    station_id: str
    priority: int


class HospitalityRLEnv(gym.Env):
    """Gymnasium-compatible multi-agent coordination environment for Hospitality Lab.

    The RL policy performs centralized sequential pair-assignment (or ``DEFER``)
    over ``Discrete(73)`` while ``HospitalityEngine`` remains 100% authoritative
    for space-time path planning, ``ReservationTable``, station dwell, collision
    avoidance, and deadlock recovery.
    """

    metadata = {"render_modes": ["ansi"], "render_fps": 10}

    def __init__(
        self,
        scenario_name: str = "protocol_b_train",
        max_steps: int = 120,
        dynamic_requests: bool = False,
        dynamic_request_range: tuple[int, int] = (2, 4),
        randomize_demand: bool = False,
        fast_forward_gamma: float = 0.99,
        reward_weights: Optional[RewardWeights] = None,
        custom_state: Optional[HospitalityState] = None,
        injection_schedule: Optional[list[ScheduledInjection]] = None,
        seed: Optional[int] = None,
        render_mode: Optional[str] = None,
        auto_fast_forward: bool = True,
    ) -> None:
        super().__init__()
        self.scenario_name = scenario_name
        self.max_steps = max_steps
        self.dynamic_requests = dynamic_requests
        self.dynamic_request_range = dynamic_request_range
        self.randomize_demand = randomize_demand
        self.fast_forward_gamma = fast_forward_gamma
        self._custom_state = custom_state.model_copy(deep=True) if custom_state is not None else None
        self._injection_schedule_override = list(injection_schedule) if injection_schedule else None
        self.render_mode = render_mode
        self.auto_fast_forward = bool(auto_fast_forward)
        self._seed_value = 0 if seed is None else int(seed)
        self._rng = np.random.default_rng(seed)

        self.observation_space = spaces.Box(
            low=0.0, high=1.0, shape=(OBS_DIM,), dtype=np.float32
        )
        self.action_space = spaces.Discrete(ACTION_DIM)

        self.engine: Optional[HospitalityEngine] = None
        self.obs_builder = HospitalityObservationBuilder(max_steps=max_steps)
        self.reward_calc = HospitalityRewardCalculator(weights=reward_weights)
        self.active_scenario: str = scenario_name
        self._micro_step: int = 0
        self._pending_injections: list[ScheduledInjection] = []
        self._injected_count: int = 0
        self._episode_reward: float = 0.0
        self._assignments_made: int = 0
        self._defer_count: int = 0
        self._invalid_count: int = 0

    @property
    def state(self) -> HospitalityState:
        if self.engine is None:
            raise RuntimeError("Environment must be reset before accessing state")
        return self.engine.state

    def _choose_scenario_id(self) -> str:
        name = self.scenario_name
        if name == "protocol_b_train":
            return str(self._rng.choice(PROTOCOL_B_TRAIN_SCENARIOS))
        if name == "protocol_b_val":
            return str(self._rng.choice(PROTOCOL_B_VAL_SCENARIOS))
        if name == "protocol_b_test":
            return str(self._rng.choice(PROTOCOL_B_TEST_SCENARIOS))
        if name in ("all_maps", "mixed", "mixed_randomized"):
            return str(self._rng.choice(PREDEFINED_SCENARIOS))
        return name

    def _build_episode_state(self) -> tuple[str, HospitalityState]:
        if self._custom_state is not None:
            st = self._custom_state.model_copy(deep=True)
            st.strategy = HospitalityStrategy.RL.value
            st.max_steps = self.max_steps
            return self.scenario_name, st

        chosen = self._choose_scenario_id()
        st = build_hospitality_state(
            map_id=chosen,
            strategy=HospitalityStrategy.RL,
            max_steps=self.max_steps,
            seed=self._seed_value,
        )
        if self.randomize_demand:
            for req in st.requests:
                req.priority = int(self._rng.integers(1, 4))
                req.effective_priority = float(req.priority)
                if req.created_step > 0:
                    req.created_step = int(self._rng.integers(1, 7))
            for agent in st.agents:
                agent.priority = int(self._rng.integers(1, 4))
        return chosen, st

    def _build_injection_schedule(self, state: HospitalityState) -> list[ScheduledInjection]:
        if not self.dynamic_requests or not state.targets or not state.stations:
            return []
        lo, hi = self.dynamic_request_range
        count = int(self._rng.integers(lo, hi + 1))
        max_trigger = max(5, min(35, self.max_steps // 3))
        schedule: list[ScheduledInjection] = []
        for _ in range(count):
            t_idx = int(self._rng.integers(0, len(state.targets)))
            s_idx = int(self._rng.integers(0, len(state.stations)))
            trig = int(self._rng.integers(4, max_trigger + 1))
            prio = int(self._rng.integers(1, 4))
            schedule.append(
                ScheduledInjection(
                    trigger_step=trig,
                    target_id=state.targets[t_idx].id,
                    station_id=state.stations[s_idx].id,
                    priority=prio,
                )
            )
        schedule.sort(key=lambda item: item.trigger_step)
        return schedule

    def _fire_due_injections(self) -> None:
        if self.engine is None or not self._pending_injections:
            return
        cur = self.engine.state.current_step
        remaining: list[ScheduledInjection] = []
        for inj in self._pending_injections:
            if inj.trigger_step <= cur:
                self.engine.inject_request(
                    target_id=inj.target_id,
                    station_id=inj.station_id,
                    priority=inj.priority,
                )
                self._injected_count += 1
            else:
                remaining.append(inj)
        self._pending_injections = remaining

    def _is_terminal(self) -> tuple[bool, bool]:
        st = self.state
        terminated = st.status in ("completed", "deadlocked")
        truncated = (not terminated) and (st.status == "max_steps_reached" or st.current_step >= self.max_steps)
        return terminated, truncated

    def _advance_engine_once(self) -> tuple[float, dict[str, float]]:
        assert self.engine is not None
        pre = self.reward_calc.capture_pre_step(self.engine.state, self.obs_builder)
        self.engine.step()
        self._fire_due_injections()
        self.obs_builder.record_sim_step(self.engine.state)
        self.engine.refresh_pending_priorities()
        self._micro_step = 0
        return self.reward_calc.compute_step_reward(pre, self.engine.state, self.obs_builder)

    def _fast_forward_until_decision(self) -> tuple[float, int]:
        """Advance engine through steps with 0 feasible pairs (or until done)."""
        assert self.engine is not None
        acc_reward = 0.0
        steps_forwarded = 0
        discount = 1.0
        while True:
            terminated, truncated = self._is_terminal()
            if terminated or truncated:
                break
            slot_reqs = self.obs_builder.get_slot_requests(self.engine.state)
            mask = build_action_mask(self.engine.state, slot_reqs)
            if count_feasible_pairs(mask) > 0:
                break
            r_sim, _ = self._advance_engine_once()
            acc_reward += discount * r_sim
            discount *= self.fast_forward_gamma
            steps_forwarded += 1
        return float(acc_reward), steps_forwarded

    def get_action_mask(self) -> np.ndarray:
        slot_reqs = self.obs_builder.get_slot_requests(self.state)
        return build_action_mask(self.state, slot_reqs)

    def get_actor_observation(self) -> np.ndarray:
        self.engine.refresh_pending_priorities()  # type: ignore[union-attr]
        return self.obs_builder.build_actor_observation(self.state, micro_step=self._micro_step)

    def get_critic_observation(self, actor_obs: Optional[np.ndarray] = None) -> np.ndarray:
        return self.obs_builder.build_critic_observation(
            self.state, actor_obs=actor_obs, micro_step=self._micro_step
        )

    def _build_info(
        self,
        *,
        action_mask: np.ndarray,
        actor_obs: np.ndarray,
        reward_components: Optional[dict[str, float]] = None,
        steps_forwarded: int = 0,
    ) -> dict[str, Any]:
        st = self.state
        m = st.metrics
        critic_obs = self.get_critic_observation(actor_obs=actor_obs)
        return {
            "scenario": self.active_scenario,
            "facility_type": st.facility_type.value,
            "status": st.status,
            "current_step": st.current_step,
            "micro_step": self._micro_step,
            "steps_forwarded": steps_forwarded,
            "feasible_pairs": count_feasible_pairs(action_mask),
            "action_mask": action_mask,
            "critic_obs": critic_obs,
            "requests_completed": m.requests_completed,
            "total_requests": m.total_requests,
            "completion_rate": float(m.completion_rate),
            "avg_service_time": m.avg_service_time,
            "resource_waits": m.resource_waits,
            "waiting_steps": m.waiting_steps,
            "deadlocks_detected": m.deadlocks_detected,
            "deadlock_incidents": m.deadlock_incidents,
            "recovery_attempts": m.recovery_attempts,
            "successful_recoveries": m.successful_recoveries,
            "collisions_prevented": m.collisions_prevented,
            "total_path_length": m.total_path_length,
            "agent_utilization": m.agent_utilization,
            "dynamic_requests_enabled": self.dynamic_requests,
            "dynamic_requests_injected": self._injected_count,
            "assignments_made": self._assignments_made,
            "defer_count": self._defer_count,
            "invalid_count": self._invalid_count,
            "episode_reward": round(self._episode_reward, 4),
            "reward_components": reward_components or {},
            "episode_reward_components": dict(self.reward_calc.episode_components),
        }

    def reset(
        self,
        *,
        seed: Optional[int] = None,
        options: Optional[dict[str, Any]] = None,
    ) -> tuple[np.ndarray, dict[str, Any]]:
        super().reset(seed=seed)
        if seed is not None:
            self._seed_value = int(seed)
            self._rng = np.random.default_rng(seed)

        if options and "scenario_name" in options:
            self.scenario_name = str(options["scenario_name"])

        chosen, initial_state = self._build_episode_state()
        self.active_scenario = chosen
        self.engine = HospitalityEngine(initial_state)
        self.engine.refresh_pending_priorities()
        self.obs_builder.reset(self.engine.state, max_steps=self.max_steps)
        self.reward_calc.reset(self.engine.state)

        self._micro_step = 0
        self._injected_count = 0
        self._pending_injections = [
            ScheduledInjection(
                trigger_step=item.trigger_step,
                target_id=item.target_id,
                station_id=item.station_id,
                priority=item.priority,
            )
            for item in (self._injection_schedule_override or self._build_injection_schedule(self.engine.state))
        ]
        self._episode_reward = 0.0
        self._assignments_made = 0
        self._defer_count = 0
        self._invalid_count = 0

        ff_reward, ff_steps = (0.0, 0)
        if self.auto_fast_forward:
            ff_reward, ff_steps = self._fast_forward_until_decision()
            self._episode_reward += ff_reward

        self.engine.refresh_pending_priorities()
        obs = self.obs_builder.build_actor_observation(self.engine.state, micro_step=self._micro_step)
        mask = self.get_action_mask()
        info = self._build_info(action_mask=mask, actor_obs=obs, steps_forwarded=ff_steps)
        return obs, info

    def step(
        self, action: int
    ) -> tuple[np.ndarray, float, bool, bool, dict[str, Any]]:
        if self.engine is None:
            raise RuntimeError("Environment must be reset before stepping")

        terminated, truncated = self._is_terminal()
        if terminated or truncated:
            obs = self.get_actor_observation()
            mask = self.get_action_mask()
            return obs, 0.0, terminated, truncated, self._build_info(action_mask=mask, actor_obs=obs)

        act_idx = int(action)
        total_reward = 0.0
        merged_comps: dict[str, float] = {}
        steps_forwarded = 0

        if act_idx == DEFER_ACTION_IDX:
            self._defer_count += 1
            r_sim, sim_comps = self._advance_engine_once()
            total_reward += r_sim
            merged_comps.update(sim_comps)
            steps_forwarded += 1
        elif 0 <= act_idx < DEFER_ACTION_IDX:
            a_slot, r_slot = decode_action(act_idx)
            slot_reqs = self.obs_builder.get_slot_requests(self.engine.state)
            mask = build_action_mask(self.engine.state, slot_reqs)

            if not mask[act_idx] or a_slot is None or r_slot is None:
                self._invalid_count += 1
                r_inv, inv_comps = self.reward_calc.compute_invalid_reward()
                total_reward += r_inv
                merged_comps.update(inv_comps)
                # Advance 1 step on invalid action so caller/check_env cannot spin endlessly.
                r_sim, sim_comps = self._advance_engine_once()
                total_reward += self.fast_forward_gamma * r_sim
                for k, v in sim_comps.items():
                    merged_comps[k] = merged_comps.get(k, 0.0) + v
                steps_forwarded += 1
            else:
                agent = self.engine.state.agents[a_slot]
                req = slot_reqs[r_slot]
                assert req is not None
                station = self.engine._station_by_id(req.station_id)
                target = self.engine._target_by_id(req.target_id)
                assert station is not None and target is not None

                self.engine.assign_request(agent.id, req.id)
                self._assignments_made += 1
                r_disp, disp_comps = self.reward_calc.compute_dispatch_reward(
                    self.engine.state, agent, req, station, target, self.obs_builder
                )
                total_reward += r_disp
                merged_comps.update(disp_comps)
                self._micro_step += 1

                # Advance engine once micro-step budget or feasible pairs are exhausted.
                next_mask = self.get_action_mask()
                if self._micro_step >= MAX_AGENTS or count_feasible_pairs(next_mask) == 0:
                    r_sim, sim_comps = self._advance_engine_once()
                    total_reward += r_sim
                    for k, v in sim_comps.items():
                        merged_comps[k] = merged_comps.get(k, 0.0) + v
                    steps_forwarded += 1
        else:
            raise ValueError(f"Action index {act_idx} out of bounds [0, {DEFER_ACTION_IDX}]")

        # Fast-forward any subsequent steps where only DEFER is valid (0 feasible pairs).
        if self.auto_fast_forward and self._micro_step == 0:
            ff_reward, ff_steps = self._fast_forward_until_decision()
            if ff_steps > 0:
                total_reward += self.fast_forward_gamma * ff_reward
                steps_forwarded += ff_steps

        self._episode_reward += total_reward
        terminated, truncated = self._is_terminal()
        self.engine.refresh_pending_priorities()
        obs = self.obs_builder.build_actor_observation(self.engine.state, micro_step=self._micro_step)
        mask = self.get_action_mask()
        info = self._build_info(
            action_mask=mask,
            actor_obs=obs,
            reward_components=merged_comps,
            steps_forwarded=steps_forwarded,
        )
        return obs, float(total_reward), terminated, truncated, info

    def render(self) -> Optional[str]:
        if self.engine is None or self.render_mode != "ansi":
            return None
        st = self.engine.state
        grid = [["." for _ in range(st.grid_width)] for _ in range(st.grid_height)]
        for obs in st.obstacles:
            grid[obs.y][obs.x] = "#"
        for bay in st.passing_bays:
            grid[bay.y][bay.x] = "B"
        for station in st.stations:
            grid[station.y][station.x] = station.code[:1]
        for target in st.targets:
            grid[target.y][target.x] = "T"
        for idx, agent in enumerate(st.agents):
            grid[agent.y][agent.x] = str(idx + 1)
        return "\n".join(" ".join(row) for row in grid)
