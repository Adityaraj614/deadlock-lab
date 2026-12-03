"""Hospitality PPO trainer and standardized 5-scenario evaluation."""

from __future__ import annotations

from pathlib import Path
import random
import threading
import time
from typing import Any, Callable, Optional

import numpy as np
import torch
import torch.nn as nn

from app.hospitality.engine import HospitalityEngine
from app.hospitality.models import HospitalityState, HospitalityStrategy
from app.hospitality.rl.actions import ACTION_DIM
from app.hospitality.rl.env import (
    PREDEFINED_SCENARIOS,
    PROTOCOL_B_TEST_SCENARIOS,
    PROTOCOL_B_TRAIN_SCENARIOS,
    PROTOCOL_B_VAL_SCENARIOS,
    HospitalityRLEnv,
    ScheduledInjection,
)
from app.hospitality.rl.observations import CRITIC_OBS_DIM, OBS_DIM
from app.hospitality.rl.policy import (
    HospitalityPolicyRunner,
    HospitalityPPOConfig,
    sanitize_hospitality_model_name,
    save_hospitality_checkpoint,
)
from app.hospitality.scenario_loader import all_hospitality_scenario_ids, build_hospitality_state
from app.rl.ppo import ActorCritic, RolloutBuffer, resolve_device


def resolve_training_scenarios(scenario_name: str) -> list[str]:
    if scenario_name == "protocol_b_train":
        return list(PROTOCOL_B_TRAIN_SCENARIOS)
    if scenario_name == "protocol_b_val":
        return list(PROTOCOL_B_VAL_SCENARIOS)
    if scenario_name == "protocol_b_test":
        return list(PROTOCOL_B_TEST_SCENARIOS)
    if scenario_name in ("all_maps", "mixed", "mixed_randomized"):
        return list(PREDEFINED_SCENARIOS)
    return [scenario_name]


def _compute_fairness_and_service_stats(state: HospitalityState) -> tuple[float, float, float, int]:
    """Return ``(avg_request_wait, fairness_score, throughput, unresolved_requests)``."""
    completed = [r for r in state.requests if r.status == "completed"]
    unresolved = len(state.requests) - len(completed)
    wait_times = [
        float((r.started_step if r.started_step is not None else state.current_step) - r.created_step)
        for r in state.requests
    ]
    avg_req_wait = float(np.mean(wait_times)) if wait_times else 0.0

    counts_map = {a.id: 0 for a in state.agents}
    for req in completed:
        if req.assigned_agent_id in counts_map:
            counts_map[req.assigned_agent_id] += 1
    counts = list(counts_map.values())
    if len(counts) > 1 and sum(counts) > 0:
        mean_c = float(np.mean(counts))
        std_c = float(np.std(counts, ddof=0))
        fairness = max(0.0, 1.0 - min(std_c / max(mean_c, 1.0), 1.0))
    else:
        fairness = 1.0 if completed else 0.0

    throughput = len(completed) / float(max(state.current_step, 1))
    return round(avg_req_wait, 2), round(fairness, 3), round(throughput, 4), unresolved


def _compute_extended_metrics(state: HospitalityState) -> dict[str, Any]:
    """Derive additional experiment metrics without inventing unavailable values."""
    requests = list(state.requests)
    completed = [request for request in requests if request.status == "completed"]
    wait_times = [
        float((request.started_step if request.started_step is not None else state.current_step) - request.created_step)
        for request in requests
    ]
    service_times = [
        float((request.completed_step or state.current_step) - (request.started_step or request.created_step))
        for request in completed
    ]
    return {
        "max_request_wait": round(max(wait_times), 2) if wait_times else 0.0,
        "max_service_time": round(max(service_times), 2) if service_times else 0.0,
        "distance_per_completed_request": round(state.metrics.total_path_length / max(len(completed), 1), 2),
        "congestion_exposure": len(state.hotspots),
        # Station occupancy/utilization is not instrumented by HospitalityMetrics.
        "station_utilization": None,
    }


def run_hospitality_episode(
    *,
    scenario_name: str,
    strategy: str,
    max_steps: int = 120,
    seed: int = 0,
    model: Optional[ActorCritic] = None,
    dynamic_requests: bool = False,
    deterministic: bool = True,
    injection_schedule: Optional[list[ScheduledInjection]] = None,
) -> dict[str, Any]:
    """Run one deterministic Hospitality episode for either RL or any traditional strategy."""
    strat = strategy.lower()
    if strat == "rl":
        if model is None:
            raise ValueError("An ActorCritic model is required to evaluate strategy='rl'")
        env = HospitalityRLEnv(
            scenario_name=scenario_name,
            max_steps=max_steps,
            dynamic_requests=dynamic_requests,
            randomize_demand=False,
            seed=seed,
            injection_schedule=injection_schedule,
        )
        obs, info = env.reset(seed=seed)
        runner = HospitalityPolicyRunner(model, deterministic=deterministic, max_steps=max_steps)
        runner.reset(env.state, max_steps=max_steps)
        terminated = False
        truncated = False
        ep_reward = 0.0
        dev = runner.device
        while not (terminated or truncated):
            mask = info["action_mask"]
            obs_t = torch.tensor(obs, dtype=torch.float32, device=dev).unsqueeze(0)
            mask_t = torch.tensor(mask, dtype=torch.bool, device=dev).unsqueeze(0)
            with torch.no_grad():
                logits = model.actor(obs_t).masked_fill(~mask_t, -1e9)
                act = int(torch.argmax(logits, dim=-1).item())
            obs, reward, terminated, truncated, info = env.step(act)
            ep_reward += reward
        st = env.state
    else:
        initial = build_hospitality_state(
            map_id=scenario_name,
            strategy=HospitalityStrategy(strat),
            max_steps=max_steps,
            seed=seed,
        )
        engine = HospitalityEngine(initial)
        schedule = []
        if dynamic_requests:
            if injection_schedule is not None:
                schedule = list(injection_schedule)
            else:
                probe_env = HospitalityRLEnv(
                    scenario_name=scenario_name,
                    max_steps=max_steps,
                    dynamic_requests=True,
                    seed=seed,
                )
                probe_env.reset(seed=seed)
                schedule = list(probe_env._pending_injections)
        while (
            engine.state.current_step < max_steps
            and engine.state.status not in ("completed", "max_steps_reached", "deadlocked", "paused")
        ):
            engine.step()
            cur = engine.state.current_step
            due = [inj for inj in schedule if inj.trigger_step <= cur]
            schedule = [inj for inj in schedule if inj.trigger_step > cur]
            for inj in due:
                engine.inject_request(
                    target_id=inj.target_id,
                    station_id=inj.station_id,
                    priority=inj.priority,
                )
        st = engine.state
        ep_reward = 0.0

    m = st.metrics
    avg_req_wait, fairness, throughput, unresolved = _compute_fairness_and_service_stats(st)
    return {
        "scenario": scenario_name,
        "strategy": strat,
        "seed": seed,
        "status": st.status,
        "dynamic_requests": dynamic_requests,
        "requests_completed": m.requests_completed,
        "total_requests": m.total_requests,
        "failed_requests": unresolved,
        "unresolved_requests": unresolved,
        "completion_rate": float(m.completion_rate),
        "makespan": st.current_step,
        "avg_service_time": m.avg_service_time,
        "avg_request_wait": avg_req_wait,
        "resource_waits": m.resource_waits,
        "waiting_steps": m.waiting_steps,
        "total_path_length": m.total_path_length,
        "congestion_hotspots": len(st.hotspots),
        "deadlocks_detected": m.deadlocks_detected,
        "deadlock_incidents": m.deadlock_incidents,
        "recovery_attempts": m.recovery_attempts,
        "successful_recoveries": m.successful_recoveries,
        "collisions_prevented": m.collisions_prevented,
        "agent_utilization": m.agent_utilization,
        "throughput": throughput,
        "fairness": fairness,
        "reward": round(ep_reward, 3),
        **_compute_extended_metrics(st),
    }


def evaluate_hospitality_policy(
    model: ActorCritic,
    *,
    scenarios: Optional[list[str]] = None,
    seeds: Optional[list[int]] = None,
    episodes_per_scenario: int = 1,
    max_steps: int = 120,
    seed: int = 1000,
    dynamic_requests: bool = False,
    deterministic: bool = True,
) -> dict[str, Any]:
    """Evaluate a trained Hospitality ``ActorCritic`` across scenarios and seeds."""
    target_scenarios: list[str]
    if scenarios:
        expanded: list[str] = []
        valid_ids = set(all_hospitality_scenario_ids())
        for item in scenarios:
            for resolved in resolve_training_scenarios(item):
                if resolved not in valid_ids:
                    raise ValueError(f"Unknown Hospitality scenario '{resolved}'")
                if resolved not in expanded:
                    expanded.append(resolved)
        target_scenarios = expanded
    else:
        target_scenarios = list(PREDEFINED_SCENARIOS)
    target_seeds = seeds if seeds is not None else [seed + i for i in range(episodes_per_scenario)]
    model.eval()

    per_scenario: dict[str, dict[str, Any]] = {}
    all_rows: list[dict[str, Any]] = []

    for s_idx, scenario_name in enumerate(target_scenarios):
        ep_rows: list[dict[str, Any]] = []
        for ep_idx, ep_seed in enumerate(target_seeds):
            run_seed = int(ep_seed) + s_idx * 100 if seeds is None else int(ep_seed)
            row = run_hospitality_episode(
                scenario_name=scenario_name,
                strategy="rl",
                max_steps=max_steps,
                seed=run_seed,
                model=model,
                dynamic_requests=dynamic_requests,
                deterministic=deterministic,
            )
            ep_rows.append(row)
            all_rows.append(row)

        per_scenario[scenario_name] = {
            "avg_completion_rate": round(float(np.mean([r["completion_rate"] for r in ep_rows])), 2),
            "avg_makespan": round(float(np.mean([r["makespan"] for r in ep_rows])), 2),
            "avg_service_time": round(float(np.mean([r["avg_service_time"] for r in ep_rows])), 2),
            "avg_request_wait": round(float(np.mean([r["avg_request_wait"] for r in ep_rows])), 2),
            "avg_resource_waits": round(float(np.mean([r["resource_waits"] for r in ep_rows])), 2),
            "avg_path_length": round(float(np.mean([r["total_path_length"] for r in ep_rows])), 2),
            "avg_deadlocks": round(float(np.mean([r["deadlocks_detected"] for r in ep_rows])), 2),
            "avg_recoveries": round(float(np.mean([r["successful_recoveries"] for r in ep_rows])), 2),
            "avg_utilization": round(float(np.mean([r["agent_utilization"] for r in ep_rows])), 2),
            "avg_throughput": round(float(np.mean([r["throughput"] for r in ep_rows])), 4),
            "avg_fairness": round(float(np.mean([r["fairness"] for r in ep_rows])), 3),
            "avg_reward": round(float(np.mean([r["reward"] for r in ep_rows])), 3),
            "episodes": ep_rows,
        }

    def _mean(key: str, dec: int = 2) -> float:
        return round(float(np.mean([r[key] for r in all_rows])), dec) if all_rows else 0.0

    # Separate split summaries under Protocol B
    def _split_avg(split_scenarios: tuple[str, ...]) -> dict[str, Any]:
        sub = [r for r in all_rows if r["scenario"] in split_scenarios]
        if not sub:
            return {}
        return {
            "scenarios": list(split_scenarios),
            "avg_completion_rate": round(float(np.mean([r["completion_rate"] for r in sub])), 2),
            "avg_makespan": round(float(np.mean([r["makespan"] for r in sub])), 2),
            "avg_service_time": round(float(np.mean([r["avg_service_time"] for r in sub])), 2),
            "avg_deadlocks": round(float(np.mean([r["deadlocks_detected"] for r in sub])), 2),
            "avg_reward": round(float(np.mean([r["reward"] for r in sub])), 3),
        }

    return {
        "dynamic_requests": dynamic_requests,
        "seeds": list(target_seeds),
        "overall": {
            "avg_completion_rate": _mean("completion_rate", 2),
            "avg_makespan": _mean("makespan", 2),
            "avg_service_time": _mean("avg_service_time", 2),
            "avg_request_wait": _mean("avg_request_wait", 2),
            "avg_resource_waits": _mean("resource_waits", 2),
            "avg_path_length": _mean("total_path_length", 2),
            "avg_deadlocks": _mean("deadlocks_detected", 2),
            "avg_recoveries": _mean("successful_recoveries", 2),
            "avg_utilization": _mean("agent_utilization", 2),
            "avg_throughput": _mean("throughput", 4),
            "avg_fairness": _mean("fairness", 3),
            "avg_reward": _mean("reward", 3),
        },
        "splits": {
            "train": _split_avg(PROTOCOL_B_TRAIN_SCENARIOS),
            "validation": _split_avg(PROTOCOL_B_VAL_SCENARIOS),
            "held_out_test": _split_avg(PROTOCOL_B_TEST_SCENARIOS),
        },
        "scenarios": per_scenario,
    }


class HospitalityPPOTrainer:
    """Trains the Hospitality coordinated-dispatch PPO policy using Protocol B by default."""

    def __init__(self, config: Optional[HospitalityPPOConfig] = None) -> None:
        self.config = config or HospitalityPPOConfig()
        self.device, self.device_note = resolve_device(self.config.device)
        self._set_seed(self.config.seed)
        self.model = ActorCritic(
            obs_dim=OBS_DIM,
            critic_obs_dim=CRITIC_OBS_DIM,
            action_dim=ACTION_DIM,
            hidden_dim=self.config.hidden_dim,
        ).to(self.device)
        self.optimizer = torch.optim.Adam(
            self.model.parameters(), lr=self.config.learning_rate, eps=1e-5
        )
        self.history: list[dict[str, Any]] = []
        self.total_timesteps: int = 0

    def _set_seed(self, seed: int) -> None:
        random.seed(seed)
        np.random.seed(seed)
        torch.manual_seed(seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(seed)

    def _ppo_update(self, buffer: RolloutBuffer) -> dict[str, float]:
        obs_t, cobs_t, mask_t, act_t, old_lp_t, adv_t, ret_t = buffer.to_tensors(self.device)
        if adv_t.numel() > 1:
            adv_t = (adv_t - adv_t.mean()) / (adv_t.std(unbiased=False) + 1e-8)

        n_samples = obs_t.shape[0]
        batch_size = max(1, min(self.config.minibatch_size, n_samples))
        indices = np.arange(n_samples)

        policy_losses: list[float] = []
        value_losses: list[float] = []
        entropies: list[float] = []

        self.model.train()
        for _ in range(self.config.ppo_epochs):
            np.random.shuffle(indices)
            for start in range(0, n_samples, batch_size):
                mb_idx = indices[start : start + batch_size]
                _, new_lp, entropy, new_val = self.model.get_action_and_value(
                    obs_t[mb_idx],
                    act_t[mb_idx],
                    action_mask=mask_t[mb_idx],
                    critic_obs=cobs_t[mb_idx],
                )
                ratio = (new_lp - old_lp_t[mb_idx]).exp()
                mb_adv = adv_t[mb_idx]
                pg_loss1 = -mb_adv * ratio
                pg_loss2 = -mb_adv * torch.clamp(
                    ratio, 1.0 - self.config.clip_eps, 1.0 + self.config.clip_eps
                )
                pg_loss = torch.max(pg_loss1, pg_loss2).mean()
                v_loss = 0.5 * ((new_val - ret_t[mb_idx]) ** 2).mean()
                ent_loss = entropy.mean()
                loss = pg_loss - self.config.entropy_coef * ent_loss + self.config.value_coef * v_loss

                self.optimizer.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(self.model.parameters(), self.config.max_grad_norm)
                self.optimizer.step()

                policy_losses.append(float(pg_loss.item()))
                value_losses.append(float(v_loss.item()))
                entropies.append(float(ent_loss.item()))

        return {
            "policy_loss": round(float(np.mean(policy_losses)), 5) if policy_losses else 0.0,
            "value_loss": round(float(np.mean(value_losses)), 5) if value_losses else 0.0,
            "entropy": round(float(np.mean(entropies)), 5) if entropies else 0.0,
        }

    def _validation_scenarios(self) -> list[str]:
        if self.config.scenario_name == "protocol_b_train":
            return list(PROTOCOL_B_VAL_SCENARIOS)
        return resolve_training_scenarios(self.config.scenario_name)

    def train(
        self,
        progress_callback: Optional[Callable[[dict[str, Any]], None]] = None,
        stop_event: Optional[threading.Event] = None,
    ) -> dict[str, Any]:
        """Run PPO training episodes and select best checkpoint strictly on validation split."""
        cfg = self.config
        train_scenarios = resolve_training_scenarios(cfg.scenario_name)
        val_scenarios = self._validation_scenarios()

        env = HospitalityRLEnv(
            scenario_name=cfg.scenario_name,
            max_steps=cfg.max_steps_per_episode,
            dynamic_requests=cfg.dynamic_requests,
            randomize_demand=cfg.randomize_demand,
            fast_forward_gamma=cfg.gamma,
            seed=cfg.seed,
        )

        buffer = RolloutBuffer()
        last_update_stats = {"policy_loss": 0.0, "value_loss": 0.0, "entropy": 0.0}
        best_val_score = -float("inf")
        best_state_dict: Optional[dict[str, torch.Tensor]] = None
        best_episode = 0
        best_val_summary: dict[str, Any] = {}
        best_ckpt_path: Optional[Path] = None
        started = time.perf_counter()
        device_label = str(self.device)
        stopped_early = False

        for episode in range(1, cfg.total_episodes + 1):
            if stop_event is not None and stop_event.is_set():
                stopped_early = True
                break

            if cfg.lr_schedule == "linear":
                frac = max(0.15, 1.0 - (episode - 1) / float(max(cfg.total_episodes, 1)))
                for pg in self.optimizer.param_groups:
                    pg["lr"] = cfg.learning_rate * frac

            obs, info = env.reset(seed=cfg.seed + episode)
            trajectory: list[tuple[np.ndarray, np.ndarray, np.ndarray, int, float, float, float, bool]] = []
            episode_reward = 0.0
            terminated = False
            truncated = False

            while not (terminated or truncated):
                if stop_event is not None and stop_event.is_set():
                    stopped_early = True
                    break

                cobs = info["critic_obs"]
                mask = info["action_mask"]

                obs_t = torch.tensor(obs, dtype=torch.float32, device=self.device).unsqueeze(0)
                cobs_t = torch.tensor(cobs, dtype=torch.float32, device=self.device).unsqueeze(0)
                mask_t = torch.tensor(mask, dtype=torch.bool, device=self.device).unsqueeze(0)

                self.model.eval()
                with torch.no_grad():
                    act_t, lp_t, _, val_t = self.model.get_action_and_value(
                        obs_t, action_mask=mask_t, critic_obs=cobs_t
                    )

                act_i = int(act_t.item())
                lp_i = float(lp_t.item())
                val_i = float(val_t.item())

                next_obs, reward, terminated, truncated, next_info = env.step(act_i)
                episode_reward += reward
                trajectory.append(
                    (obs, cobs, mask, act_i, lp_i, float(reward), val_i, bool(terminated))
                )
                self.total_timesteps += 1
                obs = next_obs
                info = next_info

            if stopped_early:
                break

            if trajectory:
                if trajectory[-1][7]:
                    last_val = 0.0
                else:
                    with torch.no_grad():
                        last_obs_t = torch.tensor(obs, dtype=torch.float32, device=self.device).unsqueeze(0)
                        last_cobs_t = torch.tensor(
                            info["critic_obs"], dtype=torch.float32, device=self.device
                        ).unsqueeze(0)
                        last_val = float(self.model.get_value(last_obs_t, last_cobs_t).item())
                buffer.add_trajectory(trajectory, last_val, cfg.gamma, cfg.gae_lambda)

            if len(buffer) >= cfg.rollout_min_transitions or episode == cfg.total_episodes:
                if len(buffer) > 0:
                    last_update_stats = self._ppo_update(buffer)
                    buffer.clear()

            ep_record = {
                "episode": episode,
                "scenario": info.get("scenario", cfg.scenario_name),
                "episode_reward": round(episode_reward, 3),
                "decisions": len(trajectory),
                "steps": int(info.get("current_step", 0)),
                "episode_length": int(info.get("current_step", 0)),
                "completion_rate": float(info.get("completion_rate", 0.0)),
                "requests_completed": int(info.get("requests_completed", 0)),
                "total_requests": int(info.get("total_requests", 0)),
                "resource_waits": int(info.get("resource_waits", 0)),
                "deadlocks": int(info.get("deadlocks_detected", 0)),
                "deadlock_incidents": int(info.get("deadlock_incidents", 0)),
                "successful_recoveries": int(info.get("successful_recoveries", 0)),
                "waiting_steps": int(info.get("waiting_steps", 0)),
                "total_timesteps": self.total_timesteps,
                "elapsed_sec": round(time.perf_counter() - started, 2),
                "device": device_label,
                **last_update_stats,
            }
            self.history.append(ep_record)

            # Checkpoint selection strictly on validation split (never held-out test!)
            should_validate = (
                episode == cfg.total_episodes
                or episode % max(1, cfg.eval_interval) == 0
                or episode == min(10, cfg.total_episodes)
            )
            if should_validate:
                val_res = evaluate_hospitality_policy(
                    self.model,
                    scenarios=val_scenarios,
                    seeds=[5001, 5002],
                    max_steps=cfg.max_steps_per_episode,
                    dynamic_requests=False,
                    deterministic=True,
                )
                val_ov = val_res["overall"]
                val_score = (
                    val_ov["avg_completion_rate"] * 2.0
                    + val_ov["avg_reward"]
                    - val_ov["avg_makespan"] * 0.25
                    - val_ov["avg_deadlocks"] * 1.0
                )
                if val_score > best_val_score or best_state_dict is None:
                    best_val_score = val_score
                    best_episode = episode
                    best_val_summary = val_res
                    best_state_dict = {
                        k: v.detach().cpu().clone() for k, v in self.model.state_dict().items()
                    }
                    best_ckpt_path = save_hospitality_checkpoint(
                        self.model,
                        self.optimizer,
                        cfg,
                        episode,
                        self.total_timesteps,
                        self.history,
                        training_scenarios=train_scenarios,
                        validation_summary=best_val_summary,
                        filename_override=cfg.model_name,
                        device_used=device_label,
                        best_episode=best_episode,
                    )

            if episode % max(1, cfg.save_interval) == 0:
                save_hospitality_checkpoint(
                    self.model,
                    self.optimizer,
                    cfg,
                    episode,
                    self.total_timesteps,
                    self.history,
                    training_scenarios=train_scenarios,
                    validation_summary=best_val_summary,
                    filename_override=cfg.model_name,
                    device_used=device_label,
                    best_episode=best_episode or episode,
                )

            if progress_callback is not None:
                progress_callback(ep_record)

        if len(buffer) > 0:
            last_update_stats = self._ppo_update(buffer)
            buffer.clear()

        if best_state_dict is not None:
            self.model.load_state_dict(
                {k: v.to(self.device) for k, v in best_state_dict.items()}
            )

        if not stopped_early:
            eval_summary = evaluate_hospitality_policy(
                self.model,
                scenarios=list(PREDEFINED_SCENARIOS),
                seeds=[0, 101, 202],
                max_steps=cfg.max_steps_per_episode,
                dynamic_requests=False,
                deterministic=True,
            )
        else:
            eval_summary = {}

        final_ckpt_path = save_hospitality_checkpoint(
            self.model,
            self.optimizer,
            cfg,
            len(self.history),
            self.total_timesteps,
            self.history,
            training_scenarios=train_scenarios,
            validation_summary=best_val_summary,
            eval_summary=eval_summary,
            filename_override=cfg.model_name,
            device_used=device_label,
            best_episode=best_episode or len(self.history),
        )

        elapsed = round(time.perf_counter() - started, 3)
        return {
            "domain": "hospitality",
            "model_id": sanitize_hospitality_model_name(cfg.model_name),
            "model_name": cfg.model_name,
            "device": device_label,
            "device_note": self.device_note,
            "stopped": stopped_early,
            "checkpoint_path": str(final_ckpt_path),
            "best_checkpoint_path": str(best_ckpt_path or final_ckpt_path),
            "best_episode": best_episode or len(self.history),
            "episodes_completed": len(self.history),
            "total_timesteps": self.total_timesteps,
            "training_time_sec": elapsed,
            "history": self.history,
            "validation_summary": best_val_summary,
            "eval_summary": eval_summary,
        }
