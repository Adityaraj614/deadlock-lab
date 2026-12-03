"""Hospitality RL policy inference runner and domain-isolated checkpoint I/O."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
from pathlib import Path
import time
from typing import Any, Optional

import numpy as np
import torch
from torch.distributions import Categorical

from app.hospitality.engine import HospitalityEngine
from app.hospitality.models import HospitalityState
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
    MAX_REQUESTS,
    MAX_STATIONS,
    OBS_DIM,
    HospitalityObservationBuilder,
)
from app.rl.ppo import (
    ActorCritic,
    _atomic_torch_save,
    _atomic_write_text,
    _sanitize_model_name,
)

HOSPITALITY_DOMAIN = "hospitality"
HOSPITALITY_SCHEMA_VERSION = "1.0"
HOSPITALITY_MODEL_VERSION = "hospitality_ppo_v1"

DEFAULT_HOSPITALITY_CHECKPOINT_DIR = (
    Path(__file__).resolve().parents[4] / "experiments" / "hospitality_rl_checkpoints"
)


@dataclass
class HospitalityPPOConfig:
    """Hyperparameters and paths for Hospitality PPO training."""

    model_name: str = "hospitality_ppo"
    scenario_name: str = "protocol_b_train"
    total_episodes: int = 300
    max_steps_per_episode: int = 120
    rollout_min_transitions: int = 256
    learning_rate: float = 3e-4
    gamma: float = 0.99
    gae_lambda: float = 0.95
    clip_eps: float = 0.2
    ppo_epochs: int = 4
    minibatch_size: int = 64
    entropy_coef: float = 0.02
    value_coef: float = 0.5
    max_grad_norm: float = 0.5
    hidden_dim: int = 256
    seed: int = 42
    save_interval: int = 50
    eval_interval: int = 25
    dynamic_requests: bool = True
    randomize_demand: bool = True
    device: str = "auto"
    lr_schedule: str = "linear"
    checkpoint_dir: str = field(default_factory=lambda: str(DEFAULT_HOSPITALITY_CHECKPOINT_DIR))

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def sanitize_hospitality_model_name(name: str) -> str:
    cleaned = "".join(c if (c.isalnum() or c in ("-", "_")) else "_" for c in name.strip())
    return cleaned or "hospitality_ppo"


def save_hospitality_checkpoint(
    model: ActorCritic,
    optimizer: Optional[torch.optim.Optimizer],
    config: HospitalityPPOConfig,
    episode: int,
    total_timesteps: int,
    history: list[dict[str, Any]],
    *,
    training_scenarios: list[str],
    eval_summary: Optional[dict[str, Any]] = None,
    validation_summary: Optional[dict[str, Any]] = None,
    filename_override: Optional[str] = None,
    device_used: Optional[str] = None,
    best_episode: Optional[int] = None,
) -> Path:
    """Persist Hospitality PPO checkpoint and metadata with strict domain tags."""
    ckpt_dir = Path(config.checkpoint_dir)
    ckpt_dir.mkdir(parents=True, exist_ok=True)
    safe_name = sanitize_hospitality_model_name(filename_override or config.model_name)
    ckpt_path = ckpt_dir / f"{safe_name}.pt"
    meta_path = ckpt_dir / f"{safe_name}.json"

    kept_history = history[-1000:]
    payload = {
        "domain": HOSPITALITY_DOMAIN,
        "schema_version": HOSPITALITY_SCHEMA_VERSION,
        "model_version": HOSPITALITY_MODEL_VERSION,
        "model_state_dict": {k: v.detach().cpu() for k, v in model.state_dict().items()},
        "optimizer_state_dict": optimizer.state_dict() if optimizer is not None else None,
        "config": config.to_dict(),
        "training_scenarios": list(training_scenarios),
        "seed": config.seed,
        "obs_dim": model.obs_dim,
        "critic_obs_dim": model.critic_obs_dim,
        "action_dim": model.action_dim,
        "hidden_dim": model.hidden_dim,
        "max_agents": MAX_AGENTS,
        "max_requests": MAX_REQUESTS,
        "max_stations": MAX_STATIONS,
        "episode": episode,
        "best_episode": best_episode or episode,
        "total_episodes": config.total_episodes,
        "total_timesteps": total_timesteps,
        "device": device_used or config.device,
        "history": kept_history,
        "validation_summary": validation_summary or {},
        "eval_summary": eval_summary or {},
    }
    _atomic_torch_save(payload, ckpt_path)

    meta = {
        "domain": HOSPITALITY_DOMAIN,
        "schema_version": HOSPITALITY_SCHEMA_VERSION,
        "model_version": HOSPITALITY_MODEL_VERSION,
        "model_id": safe_name,
        "model_name": config.model_name,
        "scenario_name": config.scenario_name,
        "training_scenarios": list(training_scenarios),
        "seed": config.seed,
        "episode": episode,
        "best_episode": best_episode or episode,
        "total_episodes": config.total_episodes,
        "total_timesteps": total_timesteps,
        "hidden_dim": model.hidden_dim,
        "obs_dim": model.obs_dim,
        "critic_obs_dim": model.critic_obs_dim,
        "action_dim": model.action_dim,
        "max_agents": MAX_AGENTS,
        "max_requests": MAX_REQUESTS,
        "max_stations": MAX_STATIONS,
        "device": device_used or config.device,
        "checkpoint_path": str(ckpt_path),
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "latest_metrics": kept_history[-1] if kept_history else {},
        "validation_summary": validation_summary or {},
        "eval_summary": eval_summary or {},
        "config": config.to_dict(),
    }
    _atomic_write_text(meta_path, json.dumps(meta, indent=2))
    return ckpt_path


def validate_hospitality_payload(payload: dict[str, Any]) -> None:
    """Reject Warehouse or schema-incompatible checkpoints."""
    domain = payload.get("domain")
    if domain != HOSPITALITY_DOMAIN:
        raise ValueError(
            f"Incompatible checkpoint domain '{domain}'; expected '{HOSPITALITY_DOMAIN}'"
        )
    schema_version = payload.get("schema_version")
    if schema_version != HOSPITALITY_SCHEMA_VERSION:
        raise ValueError(
            f"Incompatible checkpoint schema_version '{schema_version}'; expected '{HOSPITALITY_SCHEMA_VERSION}'"
        )
    obs_dim = int(payload.get("obs_dim", -1))
    critic_obs_dim = int(payload.get("critic_obs_dim", -1))
    action_dim = int(payload.get("action_dim", -1))
    if obs_dim != OBS_DIM or critic_obs_dim != CRITIC_OBS_DIM or action_dim != ACTION_DIM:
        raise ValueError(
            f"Incompatible model dimensions (obs={obs_dim}, critic={critic_obs_dim}, action={action_dim}); "
            f"expected ({OBS_DIM}, {CRITIC_OBS_DIM}, {ACTION_DIM})"
        )


def load_hospitality_checkpoint(
    checkpoint_path: str | Path,
    device: Optional[torch.device] = None,
) -> tuple[ActorCritic, dict[str, Any]]:
    """Load and validate a Hospitality PPO checkpoint."""
    dev = device or torch.device("cpu")
    payload = torch.load(Path(checkpoint_path), map_location=dev, weights_only=False)
    if not isinstance(payload, dict):
        raise ValueError("Invalid checkpoint payload format")
    validate_hospitality_payload(payload)
    model = ActorCritic(
        obs_dim=OBS_DIM,
        action_dim=ACTION_DIM,
        hidden_dim=int(payload.get("hidden_dim", 256)),
        critic_obs_dim=CRITIC_OBS_DIM,
    ).to(dev)
    model.load_state_dict(payload["model_state_dict"])
    model.eval()
    return model, payload


class HospitalityPolicyRunner:
    """Inference wrapper executing coordinated RL request dispatch on ``HospitalityEngine``."""

    def __init__(
        self,
        model: ActorCritic,
        deterministic: bool = True,
        max_steps: int = 120,
    ) -> None:
        self.model = model
        self.model.eval()
        self.deterministic = deterministic
        self.obs_builder = HospitalityObservationBuilder(max_steps=max_steps)

    @property
    def device(self) -> torch.device:
        try:
            return next(self.model.parameters()).device
        except StopIteration:
            return torch.device("cpu")

    def reset(self, state: HospitalityState, max_steps: int = 120) -> None:
        self.obs_builder.reset(state, max_steps=max_steps)

    def record_sim_step(self, state: HospitalityState) -> None:
        self.obs_builder.record_sim_step(state)

    @torch.no_grad()
    def assign_step(self, engine: HospitalityEngine) -> list[tuple[str, str]]:
        """Execute up to ``MAX_AGENTS`` coordinated assignments before ``engine.step()``."""
        assignments: list[tuple[str, str]] = []
        dev = self.device

        for micro_step in range(MAX_AGENTS):
            engine.refresh_pending_priorities()
            slot_reqs = self.obs_builder.get_slot_requests(engine.state)
            mask = build_action_mask(engine.state, slot_reqs)
            if count_feasible_pairs(mask) == 0:
                break

            obs = self.obs_builder.build_actor_observation(engine.state, micro_step=micro_step)
            obs_t = torch.tensor(obs, dtype=torch.float32, device=dev).unsqueeze(0)
            mask_t = torch.tensor(mask, dtype=torch.bool, device=dev).unsqueeze(0)
            logits = self.model.actor(obs_t).masked_fill(~mask_t, -1e9)

            if self.deterministic:
                act_idx = int(torch.argmax(logits, dim=-1).item())
            else:
                act_idx = int(Categorical(logits=logits).sample().item())

            if act_idx == DEFER_ACTION_IDX:
                break

            a_slot, r_slot = decode_action(act_idx)
            if a_slot is None or r_slot is None or a_slot >= len(engine.state.agents):
                break
            req = slot_reqs[r_slot]
            if req is None:
                break
            agent = engine.state.agents[a_slot]
            if engine.assign_request(agent.id, req.id):
                assignments.append((agent.id, req.id))
            else:
                break

        return assignments
