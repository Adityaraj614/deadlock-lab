"""PyTorch PPO training, evaluation, and checkpointing for Warehouse Lab.

Architecture note (Task 2):
Independent PPO (IPPO) suffers from multi-agent non-stationarity and high value
variance in tight warehouse bottlenecks because each robot's critic only sees
its own local observation while co-agents move simultaneously. We address this
with Centralized Training, Decentralized Execution (CTDE):
- Decentralized Actor: uses only the 251-dim egocentric observation + static
  physical action mask, so execution works on any grid size and robot count.
- Centralized Critic: during training, uses the 259-dim state augmenting the
  agent's observation with global team/congestion features to stabilize value
  estimates without requiring centralized information at inference time.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
import os
from pathlib import Path
import random
import tempfile
import threading
import time
from typing import Any, Callable, Optional

import numpy as np
import torch
import torch.nn as nn
from torch.distributions import Categorical

from app.rl.env import (
    ACTION_LIST,
    CRITIC_OBS_DIM,
    OBS_DIM,
    PREDEFINED_SCENARIOS,
    StateObservationHelper,
    WarehouseRLEnv,
)
from app.simulation.state import SimulationState


DEFAULT_CHECKPOINT_DIR = Path(__file__).resolve().parents[3] / "experiments" / "rl_checkpoints"


def resolve_device(device_pref: str = "auto") -> tuple[torch.device, Optional[str]]:
    """Resolve requested compute device ('auto', 'cuda', 'cpu') with safe CPU fallback."""
    pref = (device_pref or "auto").strip().lower()
    cuda_ok = torch.cuda.is_available()
    if pref == "cpu":
        return torch.device("cpu"), None
    if pref == "cuda":
        if cuda_ok:
            return torch.device("cuda"), None
        return torch.device("cpu"), "CUDA requested but unavailable; falling back to CPU"
    if cuda_ok:
        return torch.device("cuda"), None
    return torch.device("cpu"), None


def _layer_init(layer: nn.Linear, std: float = np.sqrt(2.0), bias_const: float = 0.0) -> nn.Linear:
    nn.init.orthogonal_(layer.weight, std)
    nn.init.constant_(layer.bias, bias_const)
    return layer


class ActorCritic(nn.Module):
    """CTDE Actor-Critic MLP for multi-agent warehouse coordination."""

    def __init__(
        self,
        obs_dim: int = OBS_DIM,
        action_dim: int = len(ACTION_LIST),
        hidden_dim: int = 128,
        critic_obs_dim: int = CRITIC_OBS_DIM,
    ) -> None:
        super().__init__()
        self.obs_dim = obs_dim
        self.critic_obs_dim = critic_obs_dim
        self.action_dim = action_dim
        self.hidden_dim = hidden_dim

        self.actor = nn.Sequential(
            _layer_init(nn.Linear(obs_dim, hidden_dim)),
            nn.Tanh(),
            _layer_init(nn.Linear(hidden_dim, hidden_dim)),
            nn.Tanh(),
            _layer_init(nn.Linear(hidden_dim, action_dim), std=0.01),
        )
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
        c_in = self._prepare_critic_obs(obs, critic_obs)
        return self.critic(c_in).squeeze(-1)

    def get_action_and_value(
        self,
        obs: torch.Tensor,
        action: Optional[torch.Tensor] = None,
        deterministic: bool = False,
        action_mask: Optional[torch.Tensor] = None,
        critic_obs: Optional[torch.Tensor] = None,
    ) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        logits = self.actor(obs)
        if action_mask is not None:
            logits = logits.masked_fill(~action_mask, -1e9)
        dist = Categorical(logits=logits)
        if action is None:
            action = torch.argmax(logits, dim=-1) if deterministic else dist.sample()
        log_prob = dist.log_prob(action)
        entropy = dist.entropy()
        value = self.get_value(obs, critic_obs)
        return action, log_prob, entropy, value


@dataclass
class PPOConfig:
    """Hyperparameters and paths for PPO training."""

    model_name: str = "warehouse_ppo"
    scenario_name: str = "mixed"
    total_episodes: int = 200
    max_steps_per_episode: int = 80
    rollout_min_transitions: int = 512
    learning_rate: float = 5e-4
    gamma: float = 0.99
    gae_lambda: float = 0.95
    clip_eps: float = 0.2
    ppo_epochs: int = 4
    minibatch_size: int = 128
    entropy_coef: float = 0.025
    value_coef: float = 0.5
    max_grad_norm: float = 0.5
    hidden_dim: int = 128
    seed: int = 42
    save_interval: int = 50
    device: str = "auto"
    lr_schedule: str = "linear"
    checkpoint_dir: str = field(default_factory=lambda: str(DEFAULT_CHECKPOINT_DIR))

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class RolloutBuffer:
    """Stores per-agent GAE-processed transitions for CTDE PPO updates."""

    def __init__(self) -> None:
        self.obs: list[np.ndarray] = []
        self.critic_obs: list[np.ndarray] = []
        self.masks: list[np.ndarray] = []
        self.actions: list[int] = []
        self.log_probs: list[float] = []
        self.advantages: list[float] = []
        self.returns: list[float] = []

    def add_trajectory(
        self,
        steps: list[tuple[np.ndarray, np.ndarray, np.ndarray, int, float, float, float, bool]],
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
            _obs_t, _cobs_t, _mask_t, _act_t, _lp_t, rew_t, val_t, done_t = steps[t]
            if t == n - 1:
                next_non_terminal = 0.0 if done_t else 1.0
                next_val = last_value
            else:
                next_non_terminal = 0.0 if done_t else 1.0
                next_val = steps[t + 1][6]
            delta = rew_t + gamma * next_val * next_non_terminal - val_t
            last_gae = delta + gamma * gae_lambda * next_non_terminal * last_gae
            advs[t] = last_gae

        for t in range(n):
            obs_t, cobs_t, mask_t, act_t, lp_t, _rew_t, val_t, _done_t = steps[t]
            self.obs.append(obs_t)
            self.critic_obs.append(cobs_t)
            self.masks.append(mask_t)
            self.actions.append(act_t)
            self.log_probs.append(lp_t)
            self.advantages.append(float(advs[t]))
            self.returns.append(float(advs[t] + val_t))

    def __len__(self) -> int:
        return len(self.obs)

    def clear(self) -> None:
        self.obs.clear()
        self.critic_obs.clear()
        self.masks.clear()
        self.actions.clear()
        self.log_probs.clear()
        self.advantages.clear()
        self.returns.clear()

    def to_tensors(
        self, device: torch.device
    ) -> tuple[
        torch.Tensor,
        torch.Tensor,
        torch.Tensor,
        torch.Tensor,
        torch.Tensor,
        torch.Tensor,
        torch.Tensor,
    ]:
        obs_t = torch.tensor(np.asarray(self.obs, dtype=np.float32), device=device)
        cobs_t = torch.tensor(np.asarray(self.critic_obs, dtype=np.float32), device=device)
        mask_t = torch.tensor(np.asarray(self.masks, dtype=bool), device=device)
        act_t = torch.tensor(self.actions, dtype=torch.long, device=device)
        lp_t = torch.tensor(self.log_probs, dtype=torch.float32, device=device)
        adv_t = torch.tensor(self.advantages, dtype=torch.float32, device=device)
        ret_t = torch.tensor(self.returns, dtype=torch.float32, device=device)
        return obs_t, cobs_t, mask_t, act_t, lp_t, adv_t, ret_t


def _sanitize_model_name(name: str) -> str:
    cleaned = "".join(c if (c.isalnum() or c in ("-", "_")) else "_" for c in name.strip())
    return cleaned or "warehouse_ppo"


def _atomic_write_text(target: Path, content: str) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: Optional[str] = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=target.parent,
            prefix=f"{target.name}.",
            suffix=".tmp",
            delete=False,
        ) as fh:
            tmp_path = fh.name
            fh.write(content)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, target)
        tmp_path = None
    finally:
        if tmp_path:
            try:
                os.unlink(tmp_path)
            except FileNotFoundError:
                pass


def _atomic_torch_save(payload: dict[str, Any], target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: Optional[str] = None
    try:
        with tempfile.NamedTemporaryFile(
            dir=target.parent,
            prefix=f"{target.name}.",
            suffix=".tmp",
            delete=False,
        ) as fh:
            tmp_path = fh.name
        torch.save(payload, tmp_path)
        os.replace(tmp_path, target)
        tmp_path = None
    finally:
        if tmp_path:
            try:
                os.unlink(tmp_path)
            except FileNotFoundError:
                pass


def save_checkpoint(
    model: ActorCritic,
    optimizer: Optional[torch.optim.Optimizer],
    config: PPOConfig,
    episode: int,
    total_timesteps: int,
    history: list[dict[str, Any]],
    eval_summary: Optional[dict[str, Any]] = None,
    filename_override: Optional[str] = None,
    device_used: Optional[str] = None,
    best_episode: Optional[int] = None,
) -> Path:
    ckpt_dir = Path(config.checkpoint_dir)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    safe_name = _sanitize_model_name(filename_override or config.model_name)
    ckpt_path = ckpt_dir / f"{safe_name}.pt"
    meta_path = ckpt_dir / f"{safe_name}.json"

    kept_history = history[-1000:]
    payload = {
        "model_state_dict": {k: v.detach().cpu() for k, v in model.state_dict().items()},
        "optimizer_state_dict": optimizer.state_dict() if optimizer is not None else None,
        "config": config.to_dict(),
        "obs_dim": model.obs_dim,
        "critic_obs_dim": model.critic_obs_dim,
        "action_dim": model.action_dim,
        "hidden_dim": model.hidden_dim,
        "episode": episode,
        "best_episode": best_episode or episode,
        "total_timesteps": total_timesteps,
        "device": device_used or config.device,
        "history": kept_history,
        "eval_summary": eval_summary or {},
    }
    _atomic_torch_save(payload, ckpt_path)

    meta = {
        "model_id": safe_name,
        "model_name": config.model_name,
        "scenario_name": config.scenario_name,
        "episode": episode,
        "best_episode": best_episode or episode,
        "total_episodes": config.total_episodes,
        "total_timesteps": total_timesteps,
        "hidden_dim": model.hidden_dim,
        "obs_dim": model.obs_dim,
        "critic_obs_dim": model.critic_obs_dim,
        "action_dim": model.action_dim,
        "device": device_used or config.device,
        "checkpoint_path": str(ckpt_path),
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "latest_metrics": kept_history[-1] if kept_history else {},
        "eval_summary": eval_summary or {},
        "config": config.to_dict(),
    }
    _atomic_write_text(meta_path, json.dumps(meta, indent=2))
    return ckpt_path


def load_checkpoint(
    checkpoint_path: str | Path,
    device: Optional[torch.device] = None,
) -> tuple[ActorCritic, dict[str, Any]]:
    dev = device or torch.device("cpu")
    payload = torch.load(Path(checkpoint_path), map_location=dev, weights_only=False)
    obs_dim = int(payload.get("obs_dim", OBS_DIM))
    critic_obs_dim = int(payload.get("critic_obs_dim", obs_dim))
    model = ActorCritic(
        obs_dim=obs_dim,
        action_dim=int(payload.get("action_dim", len(ACTION_LIST))),
        hidden_dim=int(payload.get("hidden_dim", 128)),
        critic_obs_dim=critic_obs_dim,
    ).to(dev)
    model.load_state_dict(payload["model_state_dict"])
    model.eval()
    return model, payload


class RLPolicyRunner:
    """Decentralized inference wrapper executing a trained ActorCritic on ``SimulationState``."""

    def __init__(self, model: ActorCritic, deterministic: bool = True, max_steps: int = 100) -> None:
        self.model = model
        self.model.eval()
        self.deterministic = deterministic
        self.helper = StateObservationHelper(max_steps=max_steps)

    def reset(self, state: SimulationState, max_steps: int = 100) -> None:
        self.helper.reset(state, max_steps=max_steps)

    @property
    def device(self) -> torch.device:
        try:
            return next(self.model.parameters()).device
        except StopIteration:
            return torch.device("cpu")

    @torch.no_grad()
    def select_actions(self, state: SimulationState) -> dict[str, int]:
        if state.current_step == 0 and not self.helper._bfs_maps:
            self.helper.reset(state)

        active_agents = [
            a for a in state.agents if a.position != a.goal and a.status != "completed"
        ]
        if not active_agents:
            return {a.id: 4 for a in state.agents}

        obs_list = [self.helper.build_observation(state, a.id) for a in active_agents]
        mask_list = [self.helper.build_action_mask(state, a.id) for a in active_agents]
        dev = self.device
        obs_tensor = torch.tensor(np.asarray(obs_list, dtype=np.float32), device=dev)
        if obs_tensor.shape[-1] > self.model.obs_dim:
            obs_tensor = obs_tensor[..., : self.model.obs_dim]
        mask_tensor = torch.tensor(np.asarray(mask_list, dtype=bool), device=dev)
        logits = self.model.actor(obs_tensor)
        if logits.shape[-1] == mask_tensor.shape[-1]:
            logits = logits.masked_fill(~mask_tensor, -1e9)

        action_map: dict[str, int] = {a.id: 4 for a in state.agents}
        for idx, agent in enumerate(active_agents):
            stalls = self.helper._consecutive_stalls.get(agent.id, 0)
            if self.deterministic and stalls < 3:
                action_map[agent.id] = int(torch.argmax(logits[idx]).item())
            else:
                action_map[agent.id] = int(Categorical(logits=logits[idx]).sample().item())
        self.helper.record_actions(action_map, state)
        return action_map


class PPOTrainer:
    """Trains a CTDE shared-parameter PPO policy inside ``WarehouseRLEnv``."""

    def __init__(self, config: Optional[PPOConfig] = None) -> None:
        self.config = config or PPOConfig()
        self.device, self.device_note = resolve_device(self.config.device)
        self._set_seed(self.config.seed)
        self.model = ActorCritic(
            obs_dim=OBS_DIM,
            critic_obs_dim=CRITIC_OBS_DIM,
            action_dim=len(ACTION_LIST),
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
                mb_obs = obs_t[mb_idx]
                mb_cobs = cobs_t[mb_idx]
                mb_mask = mask_t[mb_idx]
                mb_act = act_t[mb_idx]
                mb_old_lp = old_lp_t[mb_idx]
                mb_adv = adv_t[mb_idx]
                mb_ret = ret_t[mb_idx]

                _, new_lp, entropy, new_val = self.model.get_action_and_value(
                    mb_obs,
                    mb_act,
                    action_mask=mb_mask,
                    critic_obs=mb_cobs,
                )
                log_ratio = new_lp - mb_old_lp
                ratio = log_ratio.exp()

                pg_loss1 = -mb_adv * ratio
                pg_loss2 = -mb_adv * torch.clamp(
                    ratio, 1.0 - self.config.clip_eps, 1.0 + self.config.clip_eps
                )
                pg_loss = torch.max(pg_loss1, pg_loss2).mean()

                v_loss = 0.5 * ((new_val - mb_ret) ** 2).mean()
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

    def train(
        self,
        progress_callback: Optional[Callable[[dict[str, Any]], None]] = None,
        stop_event: Optional[threading.Event] = None,
    ) -> dict[str, Any]:
        """Run PPO training episodes and save checkpoints safely."""
        cfg = self.config
        env = WarehouseRLEnv(
            scenario_name=cfg.scenario_name,
            max_steps=cfg.max_steps_per_episode,
            seed=cfg.seed,
        )
        buffer = RolloutBuffer()
        last_update_stats = {"policy_loss": 0.0, "value_loss": 0.0, "entropy": 0.0}
        best_score = -float("inf")
        best_state_dict: Optional[dict[str, torch.Tensor]] = None
        best_episode = 0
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

            env.reset(seed=cfg.seed + episode)
            state = env.state
            agent_trajectories: dict[
                str, list[tuple[np.ndarray, np.ndarray, np.ndarray, int, float, float, float, bool]]
            ] = {a.id: [] for a in state.agents}
            episode_reward = 0.0
            terminated = False
            truncated = False
            info: dict[str, Any] = {}

            while not (terminated or truncated):
                if stop_event is not None and stop_event.is_set():
                    stopped_early = True
                    break

                obs_dict = env.get_all_observations()
                cobs_dict = env.get_all_critic_observations()
                mask_dict = env.get_all_action_masks()
                active_ids = [
                    a.id
                    for a in env.state.agents
                    if a.position != a.goal and a.status != "completed"
                ]
                action_map: dict[str, int] = {a.id: 4 for a in env.state.agents}
                step_samples: dict[str, tuple[np.ndarray, np.ndarray, np.ndarray, int, float, float]] = {}

                if active_ids:
                    obs_batch = np.asarray([obs_dict[aid] for aid in active_ids], dtype=np.float32)
                    cobs_batch = np.asarray([cobs_dict[aid] for aid in active_ids], dtype=np.float32)
                    mask_batch = np.asarray([mask_dict[aid] for aid in active_ids], dtype=bool)
                    obs_tensor = torch.tensor(obs_batch, device=self.device)
                    cobs_tensor = torch.tensor(cobs_batch, device=self.device)
                    mask_tensor = torch.tensor(mask_batch, device=self.device)
                    with torch.no_grad():
                        act_t, lp_t, _, val_t = self.model.get_action_and_value(
                            obs_tensor,
                            action_mask=mask_tensor,
                            critic_obs=cobs_tensor,
                        )
                    for idx, aid in enumerate(active_ids):
                        act_i = int(act_t[idx].item())
                        action_map[aid] = act_i
                        step_samples[aid] = (
                            obs_batch[idx],
                            cobs_batch[idx],
                            mask_batch[idx],
                            act_i,
                            float(lp_t[idx].item()),
                            float(val_t[idx].item()),
                        )

                _, rewards, terminated, truncated, info = env.step_multi(action_map)

                for aid, (obs_i, cobs_i, mask_i, act_i, lp_i, val_i) in step_samples.items():
                    rew_i = rewards[aid]
                    episode_reward += rew_i
                    agent_obj = next(a for a in env.state.agents if a.id == aid)
                    done_i = bool(terminated or agent_obj.position == agent_obj.goal)
                    agent_trajectories[aid].append(
                        (obs_i, cobs_i, mask_i, act_i, lp_i, rew_i, val_i, done_i)
                    )
                    self.total_timesteps += 1

            if stopped_early:
                break

            next_obs_final = env.get_all_observations()
            next_cobs_final = env.get_all_critic_observations()
            for agent in env.state.agents:
                traj = agent_trajectories.get(agent.id, [])
                if not traj:
                    continue
                if traj[-1][7]:
                    last_val = 0.0
                else:
                    with torch.no_grad():
                        obs_last = torch.tensor(
                            next_obs_final[agent.id], dtype=torch.float32, device=self.device
                        ).unsqueeze(0)
                        cobs_last = torch.tensor(
                            next_cobs_final[agent.id], dtype=torch.float32, device=self.device
                        ).unsqueeze(0)
                        last_val = float(self.model.get_value(obs_last, cobs_last).item())
                buffer.add_trajectory(traj, last_val, cfg.gamma, cfg.gae_lambda)

            if len(buffer) >= cfg.rollout_min_transitions or episode == cfg.total_episodes:
                if len(buffer) > 0:
                    last_update_stats = self._ppo_update(buffer)
                    buffer.clear()

            steps_taken = int(info.get("current_step", 0))
            ep_record = {
                "episode": episode,
                "scenario": info.get("scenario", cfg.scenario_name),
                "episode_reward": round(episode_reward, 3),
                "episode_length": steps_taken,
                "steps": steps_taken,
                "completion_rate": info.get("completion_rate", 0.0),
                "completed_agents": info.get("completed_agents", 0),
                "total_agents": info.get("total_agents", 0),
                "collisions": info.get("collisions_prevented", 0),
                "deadlocks": info.get("deadlocks_detected", 0),
                "deadlock_incidents": info.get("deadlock_incidents", 0),
                "waiting_steps": info.get("waiting_steps", 0),
                "successful_recoveries": info.get("successful_recoveries", 0),
                "total_timesteps": self.total_timesteps,
                "elapsed_sec": round(time.perf_counter() - started, 2),
                "device": device_label,
                **last_update_stats,
            }
            self.history.append(ep_record)

            recent = self.history[-min(15, len(self.history)) :]
            avg_comp = float(np.mean([h["completion_rate"] for h in recent]))
            avg_rew = float(np.mean([h["episode_reward"] for h in recent]))
            score = avg_comp * 10.0 + avg_rew
            if episode >= min(10, cfg.total_episodes) and score > best_score:
                best_score = score
                best_episode = episode
                best_state_dict = {
                    k: v.detach().cpu().clone() for k, v in self.model.state_dict().items()
                }
                best_ckpt_path = save_checkpoint(
                    self.model,
                    self.optimizer,
                    cfg,
                    episode,
                    self.total_timesteps,
                    self.history,
                    filename_override=cfg.model_name,
                    device_used=device_label,
                    best_episode=best_episode,
                )

            if episode % max(1, cfg.save_interval) == 0:
                save_checkpoint(
                    self.model,
                    self.optimizer,
                    cfg,
                    episode,
                    self.total_timesteps,
                    self.history,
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

        eval_scenarios = (
            [cfg.scenario_name]
            if cfg.scenario_name not in ("mixed", "all_maps", "procedural")
            else list(PREDEFINED_SCENARIOS)
        )
        eval_summary = evaluate_policy(
            self.model,
            scenarios=eval_scenarios,
            episodes_per_scenario=1,
            max_steps=cfg.max_steps_per_episode,
            seed=cfg.seed + 1000,
        )

        final_ckpt_path = save_checkpoint(
            self.model,
            self.optimizer,
            cfg,
            len(self.history),
            self.total_timesteps,
            self.history,
            eval_summary=eval_summary,
            filename_override=cfg.model_name,
            device_used=device_label,
            best_episode=best_episode or len(self.history),
        )

        elapsed = round(time.perf_counter() - started, 3)
        return {
            "model_id": _sanitize_model_name(cfg.model_name),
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
            "eval_summary": eval_summary,
        }


def evaluate_policy(
    model: ActorCritic,
    scenarios: Optional[list[str]] = None,
    episodes_per_scenario: int = 1,
    max_steps: int = 100,
    seed: int = 1000,
    deterministic: bool = True,
) -> dict[str, Any]:
    """Evaluate a trained ``ActorCritic`` policy across one or more scenarios."""
    target_scenarios = scenarios or list(PREDEFINED_SCENARIOS)
    model.eval()
    per_scenario: dict[str, dict[str, Any]] = {}
    all_completion_rates: list[float] = []
    all_rewards: list[float] = []
    all_steps: list[int] = []
    all_collisions: list[int] = []
    all_deadlocks: list[int] = []
    all_recoveries: list[int] = []

    for s_idx, scenario_name in enumerate(target_scenarios):
        ep_results: list[dict[str, Any]] = []
        for ep in range(episodes_per_scenario):
            env = WarehouseRLEnv(
                scenario_name=scenario_name,
                max_steps=max_steps,
                seed=seed + s_idx * 100 + ep,
            )
            env.reset(seed=seed + s_idx * 100 + ep)
            runner = RLPolicyRunner(model, deterministic=deterministic, max_steps=max_steps)
            runner.reset(env.state, max_steps=max_steps)
            terminated = False
            truncated = False
            ep_reward = 0.0
            info: dict[str, Any] = {}

            while not (terminated or truncated):
                action_map = runner.select_actions(env.state)
                _, rewards, terminated, truncated, info = env.step_multi(action_map)
                ep_reward += sum(rewards.values())

            ep_results.append(
                {
                    "completion_rate": info.get("completion_rate", 0.0),
                    "completed_agents": info.get("completed_agents", 0),
                    "total_agents": info.get("total_agents", 0),
                    "steps": info.get("current_step", 0),
                    "reward": round(ep_reward, 3),
                    "collisions": info.get("collisions_prevented", 0),
                    "deadlocks": info.get("deadlocks_detected", 0),
                    "deadlock_incidents": info.get("deadlock_incidents", 0),
                    "successful_recoveries": info.get("successful_recoveries", 0),
                    "waiting_steps": info.get("waiting_steps", 0),
                    "total_path_length": info.get("total_path_length", 0.0),
                }
            )
            all_completion_rates.append(float(info.get("completion_rate", 0.0)))
            all_rewards.append(ep_reward)
            all_steps.append(int(info.get("current_step", 0)))
            all_collisions.append(int(info.get("collisions_prevented", 0)))
            all_deadlocks.append(int(info.get("deadlocks_detected", 0)))
            all_recoveries.append(int(info.get("successful_recoveries", 0)))

        per_scenario[scenario_name] = {
            "avg_completion_rate": round(float(np.mean([r["completion_rate"] for r in ep_results])), 2),
            "avg_steps": round(float(np.mean([r["steps"] for r in ep_results])), 2),
            "avg_reward": round(float(np.mean([r["reward"] for r in ep_results])), 3),
            "avg_collisions": round(float(np.mean([r["collisions"] for r in ep_results])), 2),
            "avg_deadlocks": round(float(np.mean([r["deadlocks"] for r in ep_results])), 2),
            "avg_recoveries": round(float(np.mean([r["successful_recoveries"] for r in ep_results])), 2),
            "avg_path_length": round(float(np.mean([r["total_path_length"] for r in ep_results])), 2),
            "episodes": ep_results,
        }

    return {
        "overall": {
            "avg_completion_rate": round(float(np.mean(all_completion_rates)), 2) if all_completion_rates else 0.0,
            "avg_steps": round(float(np.mean(all_steps)), 2) if all_steps else 0.0,
            "avg_reward": round(float(np.mean(all_rewards)), 3) if all_rewards else 0.0,
            "avg_collisions": round(float(np.mean(all_collisions)), 2) if all_collisions else 0.0,
            "avg_deadlocks": round(float(np.mean(all_deadlocks)), 2) if all_deadlocks else 0.0,
            "avg_recoveries": round(float(np.mean(all_recoveries)), 2) if all_recoveries else 0.0,
        },
        "scenarios": per_scenario,
    }
