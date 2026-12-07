"""Continuous CTDE PPO trainer, checkpointing, and evaluation for Drone Lab."""

from __future__ import annotations

import json
import random
import threading
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

import numpy as np
import torch
import torch.nn as nn
from torch.distributions import Normal

from app.drone.experiments.schemas import MissionRewardConfig, ShowRewardConfig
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
from app.rl.ppo import (
    _atomic_torch_save,
    _atomic_write_text,
    _layer_init,
    resolve_device,
)

DRONE_RL_DOMAIN = "drone_lab"
DRONE_RL_SCHEMA_VERSION = "1.0"
DEFAULT_DRONE_CHECKPOINT_DIR = (
    Path(__file__).resolve().parents[4] / "experiments" / "drone_rl_checkpoints"
)


def sanitize_drone_model_name(name: str) -> str:
    cleaned = "".join(c if (c.isalnum() or c in ("-", "_")) else "_" for c in (name or "").strip())
    return cleaned or "drone_ppo"


class ContinuousActorCritic(nn.Module):
    """CTDE Continuous Actor-Critic with Gaussian policy and centralized critic."""

    def __init__(
        self,
        obs_dim: int = SHOW_OBS_DIM,
        action_dim: int = SHOW_ACTION_DIM,
        hidden_dim: int = 128,
        critic_obs_dim: int = SHOW_CRITIC_OBS_DIM,
    ) -> None:
        super().__init__()
        self.obs_dim = obs_dim
        self.critic_obs_dim = critic_obs_dim
        self.action_dim = action_dim
        self.hidden_dim = hidden_dim

        self.actor_mean = nn.Sequential(
            _layer_init(nn.Linear(obs_dim, hidden_dim)),
            nn.Tanh(),
            _layer_init(nn.Linear(hidden_dim, hidden_dim)),
            nn.Tanh(),
            _layer_init(nn.Linear(hidden_dim, action_dim), std=0.05),
            nn.Tanh(),
        )
        self.actor_logstd = nn.Parameter(torch.full((1, action_dim), -0.6))

        self.critic = nn.Sequential(
            _layer_init(nn.Linear(critic_obs_dim, hidden_dim)),
            nn.Tanh(),
            _layer_init(nn.Linear(hidden_dim, hidden_dim)),
            nn.Tanh(),
            _layer_init(nn.Linear(hidden_dim, 1), std=1.0),
        )

    def _prepare_critic_obs(
        self, obs: torch.Tensor, critic_obs: Optional[torch.Tensor] = None
    ) -> torch.Tensor:
        if critic_obs is not None:
            return critic_obs
        if self.critic_obs_dim == obs.shape[-1]:
            return obs
        if self.critic_obs_dim > obs.shape[-1]:
            pad = torch.zeros(
                (*obs.shape[:-1], self.critic_obs_dim - obs.shape[-1]),
                dtype=obs.dtype,
                device=obs.device,
            )
            return torch.cat([obs, pad], dim=-1)
        return obs[..., : self.critic_obs_dim]

    def get_value(
        self, obs: torch.Tensor, critic_obs: Optional[torch.Tensor] = None
    ) -> torch.Tensor:
        return self.critic(self._prepare_critic_obs(obs, critic_obs)).squeeze(-1)

    def get_action_and_value(
        self,
        obs: torch.Tensor,
        action: Optional[torch.Tensor] = None,
        deterministic: bool = False,
        critic_obs: Optional[torch.Tensor] = None,
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        mean = self.actor_mean(obs)
        logstd = torch.clamp(self.actor_logstd, -3.0, 0.5).expand_as(mean)
        std = torch.exp(logstd)
        dist = Normal(mean, std)
        if action is None:
            action = mean if deterministic else dist.sample()
        log_prob = dist.log_prob(action).sum(dim=-1)
        entropy = dist.entropy().sum(dim=-1)
        value = self.get_value(obs, critic_obs)
        return action, log_prob, entropy, value


class ContinuousRolloutBuffer:
    """GAE rollout buffer for multi-drone continuous CTDE PPO."""

    def __init__(self) -> None:
        self.obs: list[np.ndarray] = []
        self.critic_obs: list[np.ndarray] = []
        self.actions: list[np.ndarray] = []
        self.log_probs: list[float] = []
        self.advantages: list[float] = []
        self.returns: list[float] = []

    def add_trajectory(
        self,
        steps: list[tuple[np.ndarray, np.ndarray, np.ndarray, float, float, float, bool]],
        last_value: float,
        gamma: float,
        gae_lambda: float,
    ) -> None:
        if not steps:
            return
        n = len(steps)
        advs = np.zeros(n, dtype=np.float32)
        last_gae = 0.0
        for t in reversed(range(n)):
            _obs_t, _cobs_t, _act_t, _lp_t, rew_t, val_t, done_t = steps[t]
            next_non_terminal = 0.0 if done_t else 1.0
            next_val = last_value if t == n - 1 else steps[t + 1][5]
            delta = rew_t + gamma * next_val * next_non_terminal - val_t
            last_gae = delta + gamma * gae_lambda * next_non_terminal * last_gae
            advs[t] = last_gae

        for t in range(n):
            obs_t, cobs_t, act_t, lp_t, _rew_t, val_t, _done_t = steps[t]
            self.obs.append(obs_t)
            self.critic_obs.append(cobs_t)
            self.actions.append(act_t)
            self.log_probs.append(lp_t)
            self.advantages.append(float(advs[t]))
            self.returns.append(float(advs[t] + val_t))

    def __len__(self) -> int:
        return len(self.obs)

    def clear(self) -> None:
        self.obs.clear()
        self.critic_obs.clear()
        self.actions.clear()
        self.log_probs.clear()
        self.advantages.clear()
        self.returns.clear()

    def to_tensors(
        self, device: torch.device
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        obs_t = torch.tensor(np.asarray(self.obs, dtype=np.float32), device=device)
        cobs_t = torch.tensor(np.asarray(self.critic_obs, dtype=np.float32), device=device)
        act_t = torch.tensor(np.asarray(self.actions, dtype=np.float32), device=device)
        lp_t = torch.tensor(self.log_probs, dtype=torch.float32, device=device)
        adv_t = torch.tensor(self.advantages, dtype=torch.float32, device=device)
        ret_t = torch.tensor(self.returns, dtype=torch.float32, device=device)
        return obs_t, cobs_t, act_t, lp_t, adv_t, ret_t


@dataclass
class DronePPOConfig:
    model_name: str = "drone_ppo"
    track: str = "show"  # "show" | "mission"
    environment_id: str = ""
    target_id: str = ""
    placement_mode: str = "auto"
    total_episodes: int = 30
    max_steps_per_episode: int = 180
    rollout_min_transitions: int = 256
    learning_rate: float = 3e-4
    gamma: float = 0.99
    gae_lambda: float = 0.95
    clip_eps: float = 0.2
    ppo_epochs: int = 4
    minibatch_size: int = 64
    entropy_coef: float = 0.01
    value_coef: float = 0.5
    max_grad_norm: float = 0.5
    hidden_dim: int = 128
    seed: int = 42
    save_interval: int = 10
    device: str = "auto"
    lr_schedule: str = "linear"
    checkpoint_dir: str = field(default_factory=lambda: str(DEFAULT_DRONE_CHECKPOINT_DIR))
    reward_config: dict[str, float] = field(default_factory=dict)
    parent_model_id: Optional[str] = None
    parent_experiment_id: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def save_drone_checkpoint(
    model: ContinuousActorCritic,
    optimizer: Optional[torch.optim.Optimizer],
    config: DronePPOConfig,
    episode: int,
    total_timesteps: int,
    history: list[dict[str, Any]],
    *,
    eval_summary: Optional[dict[str, Any]] = None,
    filename_override: Optional[str] = None,
    device_used: Optional[str] = None,
    best_episode: Optional[int] = None,
    experiment_id: Optional[str] = None,
    optimizer_state_dict_override: Optional[dict[str, Any]] = None,
) -> Path:
    ckpt_dir = Path(config.checkpoint_dir)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    safe_name = sanitize_drone_model_name(filename_override or config.model_name)
    ckpt_path = ckpt_dir / f"{safe_name}.pt"
    meta_path = ckpt_dir / f"{safe_name}.json"

    kept_history = history[-1000:]
    opt_state = (
        optimizer.state_dict()
        if optimizer is not None
        else optimizer_state_dict_override
    )
    payload = {
        "domain": DRONE_RL_DOMAIN,
        "schema_version": DRONE_RL_SCHEMA_VERSION,
        "track": config.track,
        "model_state_dict": {k: v.detach().cpu() for k, v in model.state_dict().items()},
        "optimizer_state_dict": opt_state,
        "config": config.to_dict(),
        "obs_dim": model.obs_dim,
        "critic_obs_dim": model.critic_obs_dim,
        "action_dim": model.action_dim,
        "hidden_dim": model.hidden_dim,
        "episode": episode,
        "best_episode": best_episode or episode,
        "total_episodes": config.total_episodes,
        "total_timesteps": total_timesteps,
        "device": device_used or config.device,
        "experiment_id": experiment_id,
        "parent_model_id": config.parent_model_id,
        "parent_experiment_id": config.parent_experiment_id,
        "history": kept_history,
        "eval_summary": eval_summary or {},
    }
    _atomic_torch_save(payload, ckpt_path)

    meta = {
        "domain": DRONE_RL_DOMAIN,
        "schema_version": DRONE_RL_SCHEMA_VERSION,
        "track": config.track,
        "model_id": safe_name,
        "model_name": config.model_name,
        "environment_id": config.environment_id,
        "target_id": config.target_id,
        "episode": episode,
        "best_episode": best_episode or episode,
        "total_episodes": config.total_episodes,
        "total_timesteps": total_timesteps,
        "hidden_dim": model.hidden_dim,
        "obs_dim": model.obs_dim,
        "critic_obs_dim": model.critic_obs_dim,
        "action_dim": model.action_dim,
        "device": device_used or config.device,
        "experiment_id": experiment_id,
        "parent_model_id": config.parent_model_id,
        "parent_experiment_id": config.parent_experiment_id,
        "checkpoint_path": str(ckpt_path),
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "latest_metrics": kept_history[-1] if kept_history else {},
        "eval_summary": eval_summary or {},
        "config": config.to_dict(),
    }
    _atomic_write_text(meta_path, json.dumps(meta, indent=2))
    return ckpt_path


def load_drone_checkpoint(
    checkpoint_path: str | Path,
    *,
    expected_track: Optional[str] = None,
    device: Optional[torch.device] = None,
) -> tuple[ContinuousActorCritic, dict[str, Any]]:
    dev = device or torch.device("cpu")
    payload = torch.load(Path(checkpoint_path), map_location=dev, weights_only=False)
    if not isinstance(payload, dict) or payload.get("domain") != DRONE_RL_DOMAIN:
        raise ValueError("Checkpoint is not a valid Drone Lab RL model.")
    track = payload.get("track")
    if expected_track and track != expected_track:
        raise ValueError(f"Checkpoint track '{track}' is incompatible with '{expected_track}' track.")

    exp_obs = SHOW_OBS_DIM if track == "show" else MISSION_OBS_DIM
    exp_cobs = SHOW_CRITIC_OBS_DIM if track == "show" else MISSION_CRITIC_OBS_DIM
    exp_act = SHOW_ACTION_DIM if track == "show" else MISSION_ACTION_DIM

    obs_dim = int(payload.get("obs_dim", exp_obs))
    critic_obs_dim = int(payload.get("critic_obs_dim", exp_cobs))
    action_dim = int(payload.get("action_dim", exp_act))
    if obs_dim != exp_obs or critic_obs_dim != exp_cobs or action_dim != exp_act:
        raise ValueError(
            f"Incompatible model dimensions ({obs_dim}, {critic_obs_dim}, {action_dim}); expected ({exp_obs}, {exp_cobs}, {exp_act})."
        )

    model = ContinuousActorCritic(
        obs_dim=obs_dim,
        action_dim=action_dim,
        hidden_dim=int(payload.get("hidden_dim", 128)),
        critic_obs_dim=critic_obs_dim,
    ).to(dev)
    model.load_state_dict(payload["model_state_dict"])
    model.eval()
    return model, payload


def build_drone_simulation(
    *,
    track: str,
    environment: dict[str, Any],
    target_record: dict[str, Any],
    placement_mode: str = "auto",
    seed: int = 42,
    max_steps: int = 240,
    reward_config: Optional[dict[str, float]] = None,
) -> DroneShowSimulation | MissionExperimentSimulation:
    if track == "show":
        rw = ShowRewardConfig(**(reward_config or {}))
        return DroneShowSimulation(
            target_record,
            environment,
            placement_mode=placement_mode,
            seed=seed,
            max_steps=max_steps,
            reward_config=rw,
        )
    if track == "mission":
        rw = MissionRewardConfig(**(reward_config or {}))
        return MissionExperimentSimulation(
            target_record,
            environment,
            seed=seed,
            max_steps=max_steps,
            reward_config=rw,
        )
    raise ValueError(f"Unsupported simulation track '{track}'")


def run_single_drone_episode(
    *,
    track: str,
    environment: dict[str, Any],
    target_record: dict[str, Any],
    algorithm: str,
    seed: int,
    max_steps: int,
    placement_mode: str = "auto",
    reward_config: Optional[dict[str, float]] = None,
    model: Optional[ContinuousActorCritic] = None,
    device: Optional[torch.device] = None,
    step_callback: Optional[Callable[[dict[str, Any]], None]] = None,
    pause_event: Optional[threading.Event] = None,
    stop_event: Optional[threading.Event] = None,
    step_delay: float = 0.0,
) -> dict[str, Any]:
    """Run one deterministic episode for either Baseline or trained PPO policy."""
    sim = build_drone_simulation(
        track=track,
        environment=environment,
        target_record=target_record,
        placement_mode=placement_mode,
        seed=seed,
        max_steps=max_steps,
        reward_config=reward_config,
    )
    if track == "show":
        sim.start()

    dev = device or (
        next(model.parameters()).device if model is not None else torch.device("cpu")
    )
    if model is not None:
        model.eval()

    if step_callback is not None:
        step_callback(sim.serialize_state())

    done = False
    while not done:
        if stop_event is not None and stop_event.is_set():
            break
        while pause_event is not None and pause_event.is_set():
            if stop_event is not None and stop_event.is_set():
                break
            time.sleep(0.05)
        if stop_event is not None and stop_event.is_set():
            break

        if algorithm == "ppo":
            if model is None:
                raise ValueError("A trained model is required to run algorithm='ppo'.")
            obs, _ = sim.get_observations()
            obs_t = torch.tensor(obs, dtype=torch.float32, device=dev)
            with torch.no_grad():
                act_t, _, _, _ = model.get_action_and_value(obs_t, deterministic=True)
            actions = np.clip(act_t.cpu().numpy(), -1.0, 1.0)
            step_res = sim.step(actions)
        else:
            step_res = sim.step(None)

        done = bool(step_res["done"])
        if step_callback is not None:
            step_callback(step_res["state"])
        if step_delay > 0.0 and not done:
            time.sleep(step_delay)

    final_state = sim.serialize_state()
    metrics = final_state["metrics"]
    return {
        "seed": seed,
        "algorithm": algorithm,
        "status": final_state["status"],
        "metrics": metrics,
        "finalState": final_state,
    }


def aggregate_evaluation_runs(track: str, runs: list[dict[str, Any]]) -> dict[str, Any]:
    if not runs:
        return {}
    metrics_list = [r["metrics"] for r in runs]
    keys = (
        [
            "formationAccuracy",
            "formationCompletion",
            "formationPositionError",
            "transitionCompletion",
            "averageTransitionTime",
            "trajectorySmoothness",
            "collisionEvents",
            "unsafeSeparationEvents",
            "minSeparation",
            "obstacleViolations",
            "elapsedTime",
            "episodeReward",
        ]
        if track == "show"
        else [
            "missionSuccessRate",
            "taskCompletion",
            "waypointCompletion",
            "executionTime",
            "totalDistance",
            "pathEfficiency",
            "searchCoverage",
            "targetsDetected",
            "collisionCount",
            "unsafeSeparationEvents",
            "minSeparation",
            "obstacleViolations",
            "trajectorySmoothness",
            "episodeReward",
        ]
    )

    agg: dict[str, Any] = {"runs": len(runs)}
    for key in keys:
        vals = [float(m[key]) for m in metrics_list if m.get(key) is not None]
        if not vals:
            agg[key] = None
        else:
            agg[key] = round(float(np.mean(vals)), 3)
            agg[f"{key}_std"] = round(float(np.std(vals, ddof=0)), 3)
            agg[f"{key}_min"] = round(float(np.min(vals)), 3)
            agg[f"{key}_max"] = round(float(np.max(vals)), 3)
    if track == "mission":
        agg["energyConsumption"] = None
        agg["totalZones"] = metrics_list[0].get("totalZones")
        agg["completedZones"] = round(float(np.mean([m.get("completedZones", 0) for m in metrics_list])), 2)
        agg["totalTargets"] = metrics_list[0].get("totalTargets")
    else:
        agg["fleetSize"] = metrics_list[0].get("fleetSize")
        agg["totalTransitions"] = metrics_list[0].get("totalTransitions")
    return agg


class DronePPOTrainer:
    """Trains or continues training a continuous CTDE PPO policy for Drone Show or Mission."""

    def __init__(
        self,
        config: DronePPOConfig,
        environment: dict[str, Any],
        target_record: dict[str, Any],
        *,
        resume_checkpoint_path: Optional[str | Path] = None,
    ) -> None:
        self.config = config
        self.environment = environment
        self.target_record = target_record
        self.device, self.device_note = resolve_device(config.device)
        self._set_seed(config.seed)

        obs_dim = SHOW_OBS_DIM if config.track == "show" else MISSION_OBS_DIM
        cobs_dim = SHOW_CRITIC_OBS_DIM if config.track == "show" else MISSION_CRITIC_OBS_DIM
        act_dim = SHOW_ACTION_DIM if config.track == "show" else MISSION_ACTION_DIM

        self.history: list[dict[str, Any]] = []
        self.total_timesteps: int = 0
        self.start_episode: int = 0
        self.best_episode: int = 0
        self.best_reward: float = -float("inf")

        if resume_checkpoint_path is not None:
            self.model, payload = load_drone_checkpoint(
                resume_checkpoint_path,
                expected_track=config.track,
                device=self.device,
            )
            self.optimizer = torch.optim.Adam(
                self.model.parameters(), lr=config.learning_rate, eps=1e-5
            )
            opt_state = payload.get("optimizer_state_dict")
            if opt_state:
                try:
                    self.optimizer.load_state_dict(opt_state)
                    for pg in self.optimizer.param_groups:
                        pg["lr"] = config.learning_rate
                except Exception:
                    pass
            self.history = list(payload.get("history") or [])
            self.total_timesteps = int(payload.get("total_timesteps", 0))
            self.start_episode = int(payload.get("episode", len(self.history)))
            self.best_episode = int(payload.get("best_episode", self.start_episode))
            if self.history:
                self.best_reward = max(float(h.get("episode_reward", -1e9)) for h in self.history)
        else:
            self.model = ContinuousActorCritic(
                obs_dim=obs_dim,
                critic_obs_dim=cobs_dim,
                action_dim=act_dim,
                hidden_dim=config.hidden_dim,
            ).to(self.device)
            self.optimizer = torch.optim.Adam(
                self.model.parameters(), lr=config.learning_rate, eps=1e-5
            )

    @staticmethod
    def _set_seed(seed: int) -> None:
        random.seed(seed)
        np.random.seed(seed)
        torch.manual_seed(seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(seed)

    def _ppo_update(self, buffer: ContinuousRolloutBuffer) -> dict[str, float]:
        obs_t, cobs_t, act_t, old_lp_t, adv_t, ret_t = buffer.to_tensors(self.device)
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
                    action=act_t[mb_idx],
                    critic_obs=cobs_t[mb_idx],
                )
                log_ratio = torch.clamp(new_lp - old_lp_t[mb_idx], -20.0, 20.0)
                ratio = log_ratio.exp()
                mb_adv = adv_t[mb_idx]
                pg1 = -mb_adv * ratio
                pg2 = -mb_adv * torch.clamp(ratio, 1.0 - self.config.clip_eps, 1.0 + self.config.clip_eps)
                pg_loss = torch.max(pg1, pg2).mean()
                v_loss = 0.5 * ((new_val - ret_t[mb_idx]) ** 2).mean()
                ent_loss = entropy.mean()
                loss = pg_loss - self.config.entropy_coef * ent_loss + self.config.value_coef * v_loss
                if not torch.isfinite(loss):
                    continue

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

    def train(
        self,
        *,
        experiment_id: Optional[str] = None,
        progress_callback: Optional[Callable[[dict[str, Any]], None]] = None,
        live_frame_callback: Optional[Callable[[dict[str, Any]], None]] = None,
        pause_event: Optional[threading.Event] = None,
        stop_event: Optional[threading.Event] = None,
    ) -> dict[str, Any]:
        cfg = self.config
        buffer = ContinuousRolloutBuffer()
        last_update_stats = {"policy_loss": 0.0, "value_loss": 0.0, "entropy": 0.0}
        best_state_dict: Optional[dict[str, torch.Tensor]] = None
        best_ckpt_path: Optional[Path] = None
        started = time.perf_counter()
        device_label = str(self.device)
        stopped_early = False

        for ep_offset in range(1, cfg.total_episodes + 1):
            if stop_event is not None and stop_event.is_set():
                stopped_early = True
                break
            while pause_event is not None and pause_event.is_set():
                if stop_event is not None and stop_event.is_set():
                    stopped_early = True
                    break
                time.sleep(0.05)
            if stopped_early:
                break

            episode = self.start_episode + ep_offset
            if cfg.lr_schedule == "linear":
                frac = max(0.2, 1.0 - (ep_offset - 1) / float(max(cfg.total_episodes, 1)))
                for pg in self.optimizer.param_groups:
                    pg["lr"] = cfg.learning_rate * frac

            sim = build_drone_simulation(
                track=cfg.track,
                environment=self.environment,
                target_record=self.target_record,
                placement_mode=cfg.placement_mode,
                seed=cfg.seed + episode,
                max_steps=cfg.max_steps_per_episode,
                reward_config=cfg.reward_config,
            )
            if cfg.track == "show":
                sim.start()

            n_drones = sim.fleet_size
            trajectories: list[list[tuple[np.ndarray, np.ndarray, np.ndarray, float, float, float, bool]]] = [
                [] for _ in range(n_drones)
            ]
            done = False
            step_idx = 0

            while not done:
                if stop_event is not None and stop_event.is_set():
                    stopped_early = True
                    break
                while pause_event is not None and pause_event.is_set():
                    if stop_event is not None and stop_event.is_set():
                        stopped_early = True
                        break
                    time.sleep(0.05)
                if stopped_early:
                    break

                obs_np, cobs_np = sim.get_observations()
                obs_t = torch.tensor(obs_np, dtype=torch.float32, device=self.device)
                cobs_t = torch.tensor(cobs_np, dtype=torch.float32, device=self.device)
                with torch.no_grad():
                    raw_act_t, lp_t, _, val_t = self.model.get_action_and_value(
                        obs_t, critic_obs=cobs_t
                    )
                raw_act_np = raw_act_t.cpu().numpy()
                clipped_act_np = np.clip(raw_act_np, -1.0, 1.0)
                lp_np = lp_t.cpu().numpy()
                val_np = val_t.cpu().numpy()

                step_res = sim.step(clipped_act_np)
                rewards_np = step_res["rewards"]
                done = bool(step_res["done"])

                for i in range(n_drones):
                    trajectories[i].append(
                        (
                            obs_np[i],
                            cobs_np[i],
                            raw_act_np[i],
                            float(lp_np[i]),
                            float(rewards_np[i]),
                            float(val_np[i]),
                            done,
                        )
                    )
                    self.total_timesteps += 1

                step_idx += 1
                if live_frame_callback is not None and (step_idx % 4 == 0 or done):
                    live_frame_callback(step_res["state"])

            if stopped_early:
                break

            next_obs, next_cobs = sim.get_observations()
            with torch.no_grad():
                last_vals = self.model.get_value(
                    torch.tensor(next_obs, dtype=torch.float32, device=self.device),
                    torch.tensor(next_cobs, dtype=torch.float32, device=self.device),
                ).cpu().numpy()

            for i in range(n_drones):
                if trajectories[i]:
                    lv = 0.0 if trajectories[i][-1][6] else float(last_vals[i])
                    buffer.add_trajectory(trajectories[i], lv, cfg.gamma, cfg.gae_lambda)

            adaptive_min = min(cfg.rollout_min_transitions, max(64, n_drones * cfg.max_steps_per_episode))
            if len(buffer) >= adaptive_min or ep_offset == cfg.total_episodes:
                if len(buffer) > 0:
                    last_update_stats = self._ppo_update(buffer)
                    buffer.clear()

            metrics = sim.compute_metrics()
            ep_reward = float(metrics.get("episodeReward", 0.0))
            ep_record = {
                "episode": episode,
                "local_episode": ep_offset,
                "episode_reward": round(ep_reward, 3),
                "steps": int(metrics.get("stepCount", 0)),
                "total_timesteps": self.total_timesteps,
                "elapsed_sec": round(time.perf_counter() - started, 2),
                "device": device_label,
                **last_update_stats,
                "metrics": metrics,
            }
            self.history.append(ep_record)

            if ep_reward > self.best_reward:
                self.best_reward = ep_reward
                self.best_episode = episode
                best_state_dict = {
                    k: v.detach().cpu().clone() for k, v in self.model.state_dict().items()
                }
                best_ckpt_path = save_drone_checkpoint(
                    self.model,
                    self.optimizer,
                    cfg,
                    episode,
                    self.total_timesteps,
                    self.history,
                    filename_override=cfg.model_name,
                    device_used=device_label,
                    best_episode=self.best_episode,
                    experiment_id=experiment_id,
                )

            if ep_offset % max(1, cfg.save_interval) == 0:
                save_drone_checkpoint(
                    self.model,
                    self.optimizer,
                    cfg,
                    episode,
                    self.total_timesteps,
                    self.history,
                    filename_override=cfg.model_name,
                    device_used=device_label,
                    best_episode=self.best_episode or episode,
                    experiment_id=experiment_id,
                )

            if progress_callback is not None:
                progress_callback(ep_record)

        if len(buffer) > 0:
            last_update_stats = self._ppo_update(buffer)
            buffer.clear()

        if best_state_dict is not None and not stopped_early:
            self.model.load_state_dict({k: v.to(self.device) for k, v in best_state_dict.items()})

        total_ep_done = self.history[-1]["episode"] if self.history else self.start_episode
        final_ckpt_path = save_drone_checkpoint(
            self.model,
            self.optimizer,
            cfg,
            total_ep_done,
            self.total_timesteps,
            self.history,
            filename_override=cfg.model_name,
            device_used=device_label,
            best_episode=self.best_episode or total_ep_done,
            experiment_id=experiment_id,
        )

        return {
            "model_id": sanitize_drone_model_name(cfg.model_name),
            "model_name": cfg.model_name,
            "track": cfg.track,
            "device": device_label,
            "device_note": self.device_note,
            "stopped": stopped_early,
            "checkpoint_path": str(final_ckpt_path),
            "best_checkpoint_path": str(best_ckpt_path or final_ckpt_path),
            "best_episode": self.best_episode or total_ep_done,
            "best_reward": round(self.best_reward, 3) if self.history else 0.0,
            "episodes_completed": len(self.history),
            "total_timesteps": self.total_timesteps,
            "training_time_sec": round(time.perf_counter() - started, 3),
            "history": self.history,
        }
