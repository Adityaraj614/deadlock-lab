"""Hospitality RL service: model registry, background training, evaluation, and results."""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import tempfile
import threading
import time
from typing import Any, Optional
import uuid

import torch

from app.hospitality.rl.actions import ACTION_DIM, DEFER_ACTION_IDX
from app.hospitality.rl.env import (
    PREDEFINED_SCENARIOS,
    PROTOCOL_B_TEST_SCENARIOS,
    PROTOCOL_B_TRAIN_SCENARIOS,
    PROTOCOL_B_VAL_SCENARIOS,
)
from app.hospitality.rl.live import validate_hospitality_scenario_name
from app.hospitality.rl.observations import (
    AGENT_FEAT_DIM,
    CRITIC_EXTRA_DIM,
    CRITIC_OBS_DIM,
    GLOBAL_FEAT_DIM,
    MAX_AGENTS,
    MAX_REQUESTS,
    MAX_STATIONS,
    OBS_DIM,
    PAIR_FEAT_DIM,
    REQ_FEAT_DIM,
    STATION_FEAT_DIM,
)
from app.hospitality.rl.policy import (
    DEFAULT_HOSPITALITY_CHECKPOINT_DIR,
    HOSPITALITY_DOMAIN,
    HOSPITALITY_MODEL_VERSION,
    HOSPITALITY_SCHEMA_VERSION,
    HospitalityPolicyRunner,
    HospitalityPPOConfig,
    load_hospitality_checkpoint,
    sanitize_hospitality_model_name,
    save_hospitality_checkpoint,
)
from app.hospitality.rl.rewards import RewardWeights
from app.hospitality.rl.trainer import (
    HospitalityPPOTrainer,
    evaluate_hospitality_policy,
    resolve_training_scenarios,
)
from app.hospitality.scenario_loader import list_hospitality_summaries
from app.rl.ppo import ActorCritic, resolve_device

DEFAULT_HOSPITALITY_RESULTS_PATH = (
    Path(__file__).resolve().parents[4] / "experiments" / "hospitality_rl_results.json"
)


class HospitalityRLService:
    """Coordinates Hospitality RL checkpoints, background training, and evaluation."""

    def __init__(
        self,
        checkpoint_dir: Optional[Path] = None,
        results_path: Optional[Path] = None,
    ) -> None:
        self.checkpoint_dir = Path(checkpoint_dir or DEFAULT_HOSPITALITY_CHECKPOINT_DIR)
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        self.results_path = Path(results_path or DEFAULT_HOSPITALITY_RESULTS_PATH)
        self._lock = threading.Lock()
        self._loaded_model_id: Optional[str] = None
        self._loaded_model: Optional[ActorCritic] = None
        self._loaded_metadata: dict[str, Any] = {}
        self._stop_event = threading.Event()
        self._training_thread: Optional[threading.Thread] = None
        self._training_state: dict[str, Any] = self._empty_training_state()

    @staticmethod
    def _empty_training_state() -> dict[str, Any]:
        dev, _ = resolve_device("auto")
        return {
            "domain": HOSPITALITY_DOMAIN,
            "status": "idle",
            "model_id": None,
            "model_name": None,
            "scenario_name": None,
            "device": str(dev),
            "cuda_available": torch.cuda.is_available(),
            "cuda_device_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
            "current_episode": 0,
            "total_episodes": 0,
            "best_episode": 0,
            "progress_pct": 0.0,
            "total_timesteps": 0,
            "elapsed_sec": 0.0,
            "latest_episode": None,
            "history": [],
            "validation_summary": None,
            "eval_summary": None,
            "error": None,
            "started_at": None,
            "finished_at": None,
        }

    def list_models(self) -> list[dict[str, Any]]:
        """List all valid Hospitality RL checkpoints in ``self.checkpoint_dir``."""
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        models: list[dict[str, Any]] = []
        seen_ids: set[str] = set()

        for meta_path in sorted(
            self.checkpoint_dir.glob("*.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        ):
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if meta.get("domain") != HOSPITALITY_DOMAIN:
                continue
            model_id = str(meta.get("model_id") or meta_path.stem)
            ckpt_path = self.checkpoint_dir / f"{model_id}.pt"
            if not ckpt_path.exists():
                continue
            seen_ids.add(model_id)
            meta["model_id"] = model_id
            meta["checkpoint_path"] = str(ckpt_path)
            meta["loaded"] = model_id == self._loaded_model_id
            meta["compatible"] = (
                meta.get("schema_version") == HOSPITALITY_SCHEMA_VERSION
                and int(meta.get("obs_dim", -1)) == OBS_DIM
                and int(meta.get("critic_obs_dim", -1)) == CRITIC_OBS_DIM
                and int(meta.get("action_dim", -1)) == ACTION_DIM
            )
            models.append(meta)

        for ckpt_path in sorted(
            self.checkpoint_dir.glob("*.pt"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        ):
            model_id = ckpt_path.stem
            if model_id in seen_ids:
                continue
            try:
                _, payload = load_hospitality_checkpoint(ckpt_path)
            except Exception:
                continue
            models.append(
                {
                    "domain": HOSPITALITY_DOMAIN,
                    "schema_version": payload.get("schema_version", HOSPITALITY_SCHEMA_VERSION),
                    "model_version": payload.get("model_version", "hospitality_ppo_v1"),
                    "model_id": model_id,
                    "model_name": payload.get("config", {}).get("model_name", model_id),
                    "scenario_name": payload.get("config", {}).get("scenario_name", "unknown"),
                    "episode": int(payload.get("episode", 0)),
                    "best_episode": int(payload.get("best_episode", 0)),
                    "total_episodes": int(payload.get("total_episodes", 0)),
                    "total_timesteps": int(payload.get("total_timesteps", 0)),
                    "obs_dim": int(payload.get("obs_dim", OBS_DIM)),
                    "critic_obs_dim": int(payload.get("critic_obs_dim", CRITIC_OBS_DIM)),
                    "action_dim": int(payload.get("action_dim", ACTION_DIM)),
                    "checkpoint_path": str(ckpt_path),
                    "loaded": model_id == self._loaded_model_id,
                    "compatible": True,
                    "latest_metrics": {},
                    "eval_summary": payload.get("eval_summary", {}),
                }
            )

        return models

    def resolve_model_path(self, model_id: Optional[str] = None) -> Path:
        if model_id is None:
            if self._loaded_model_id is not None:
                model_id = self._loaded_model_id
            else:
                models = [m for m in self.list_models() if m.get("compatible", True)]
                if not models:
                    raise FileNotFoundError("No trained Hospitality RL models available")
                model_id = str(models[0]["model_id"])

        safe_id = sanitize_hospitality_model_name(model_id)
        ckpt_path = self.checkpoint_dir / f"{safe_id}.pt"
        if not ckpt_path.exists():
            raise FileNotFoundError(f"Hospitality RL model '{model_id}' not found")
        return ckpt_path

    def get_model_metadata(self, model_id: str) -> dict[str, Any]:
        ckpt_path = self.resolve_model_path(model_id)
        safe_id = ckpt_path.stem
        meta_path = self.checkpoint_dir / f"{safe_id}.json"
        if meta_path.exists():
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                meta["loaded"] = safe_id == self._loaded_model_id
                return meta
            except (OSError, json.JSONDecodeError):
                pass
        _, payload = load_hospitality_checkpoint(ckpt_path)
        return {
            "domain": payload.get("domain"),
            "schema_version": payload.get("schema_version"),
            "model_version": payload.get("model_version"),
            "model_id": safe_id,
            "model_name": payload.get("config", {}).get("model_name", safe_id),
            "scenario_name": payload.get("config", {}).get("scenario_name", "unknown"),
            "obs_dim": payload.get("obs_dim"),
            "critic_obs_dim": payload.get("critic_obs_dim"),
            "action_dim": payload.get("action_dim"),
            "episode": payload.get("episode", 0),
            "best_episode": payload.get("best_episode", 0),
            "total_timesteps": payload.get("total_timesteps", 0),
            "eval_summary": payload.get("eval_summary", {}),
            "loaded": safe_id == self._loaded_model_id,
        }

    def load_model(self, model_id: str) -> dict[str, Any]:
        ckpt_path = self.resolve_model_path(model_id)
        try:
            model, payload = load_hospitality_checkpoint(ckpt_path)
        except Exception as exc:
            raise ValueError(
                f"Hospitality RL model '{model_id}' is invalid or incompatible: {exc}"
            ) from exc

        safe_id = ckpt_path.stem
        meta = self.get_model_metadata(safe_id)
        with self._lock:
            self._loaded_model_id = safe_id
            self._loaded_model = model
            self._loaded_metadata = dict(meta)
            self._loaded_metadata["loaded"] = True
            return dict(self._loaded_metadata)

    def unload_model(self) -> None:
        with self._lock:
            self._loaded_model_id = None
            self._loaded_model = None
            self._loaded_metadata = {}

    def save_model_as(self, new_name: str, source_model_id: Optional[str] = None) -> dict[str, Any]:
        cleaned_name = str(new_name or "").strip()
        if not cleaned_name or not any(ch.isalnum() for ch in cleaned_name):
            raise ValueError("Model name must contain at least one alphanumeric character")
        safe_target = sanitize_hospitality_model_name(cleaned_name)
        if safe_target == "hospitality_ppo" and (self.checkpoint_dir / "hospitality_ppo.pt").exists():
            raise ValueError(
                "Cannot overwrite protected baseline checkpoint 'hospitality_ppo'; choose a new checkpoint name"
            )
        src_path = self.resolve_model_path(source_model_id)
        try:
            model, payload = load_hospitality_checkpoint(src_path)
        except Exception as exc:
            raise ValueError(
                f"Hospitality RL model '{source_model_id or src_path.stem}' is incompatible: {exc}"
            ) from exc

        raw_cfg = dict(payload.get("config") or {})
        raw_cfg["model_name"] = new_name.strip() or safe_target
        raw_cfg["checkpoint_dir"] = str(self.checkpoint_dir)
        cfg = self._build_config(raw_cfg)
        train_scenarios = list(
            payload.get("training_scenarios") or resolve_training_scenarios(cfg.scenario_name)
        )
        save_hospitality_checkpoint(
            model,
            None,
            cfg,
            int(payload.get("episode", 0)),
            int(payload.get("total_timesteps", 0)),
            list(payload.get("history") or []),
            training_scenarios=train_scenarios,
            validation_summary=payload.get("validation_summary") or {},
            eval_summary=payload.get("eval_summary") or {},
            filename_override=safe_target,
            device_used=str(payload.get("device", "cpu")),
            best_episode=int(payload.get("best_episode", payload.get("episode", 0))),
        )
        return self.load_model(safe_target)

    def get_loaded_model(self, model_id: Optional[str] = None) -> tuple[str, ActorCritic]:
        with self._lock:
            if model_id is None and self._loaded_model is not None and self._loaded_model_id is not None:
                return self._loaded_model_id, self._loaded_model
            if (
                model_id is not None
                and sanitize_hospitality_model_name(model_id) == self._loaded_model_id
                and self._loaded_model is not None
            ):
                return self._loaded_model_id, self._loaded_model

        if model_id is not None:
            self.load_model(model_id)
        else:
            models = [m for m in self.list_models() if m.get("compatible", True)]
            if not models:
                raise FileNotFoundError("No trained Hospitality RL models available. Train a policy first.")
            self.load_model(str(models[0]["model_id"]))
        with self._lock:
            assert self._loaded_model is not None and self._loaded_model_id is not None
            return self._loaded_model_id, self._loaded_model

    def create_policy_runner(
        self,
        model_id: Optional[str] = None,
        deterministic: bool = True,
        max_steps: int = 120,
    ) -> tuple[str, HospitalityPolicyRunner]:
        resolved_id, model = self.get_loaded_model(model_id)
        return resolved_id, HospitalityPolicyRunner(model, deterministic=deterministic, max_steps=max_steps)

    def delete_model(self, model_id: str) -> None:
        safe_id = sanitize_hospitality_model_name(model_id)
        ckpt_path = self.checkpoint_dir / f"{safe_id}.pt"
        meta_path = self.checkpoint_dir / f"{safe_id}.json"
        if not ckpt_path.exists():
            raise FileNotFoundError(f"Hospitality RL model '{model_id}' not found")
        if (
            safe_id == "hospitality_ppo"
            and self.checkpoint_dir.resolve() == DEFAULT_HOSPITALITY_CHECKPOINT_DIR.resolve()
        ):
            raise ValueError("Cannot delete protected baseline checkpoint 'hospitality_ppo'")
        ckpt_path.unlink(missing_ok=True)
        meta_path.unlink(missing_ok=True)
        with self._lock:
            if self._loaded_model_id == safe_id:
                self._loaded_model_id = None
                self._loaded_model = None
                self._loaded_metadata = {}

    def get_status(self) -> dict[str, Any]:
        with self._lock:
            snapshot = dict(self._training_state)
            snapshot["history"] = list(self._training_state["history"])
            snapshot["loaded_model_id"] = self._loaded_model_id
            snapshot["loaded_model"] = dict(self._loaded_metadata) if self._loaded_metadata else None
            snapshot["cuda_available"] = torch.cuda.is_available()
            snapshot["cuda_device_name"] = (
                torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
            )
            if snapshot["status"] == "running" and snapshot["started_at"]:
                snapshot["elapsed_sec"] = round(time.time() - float(snapshot["started_at"]), 2)
            return snapshot

    def _build_config(self, params: dict[str, Any]) -> HospitalityPPOConfig:
        raw_name = str(params.get("model_name") or "hospitality_ppo_custom").strip()
        if not raw_name or not any(ch.isalnum() for ch in raw_name):
            raise ValueError("model_name must contain at least one alphanumeric character")
        scenario_name = validate_hospitality_scenario_name(
            str(params.get("scenario_name") or "protocol_b_train")
        )
        lr_schedule = str(params.get("lr_schedule", "linear")).strip().lower()
        if lr_schedule not in ("linear", "constant"):
            raise ValueError("lr_schedule must be 'linear' or 'constant'")
        device = str(params.get("device", "auto")).strip().lower()
        if device not in ("auto", "cpu", "cuda"):
            raise ValueError("device must be 'auto', 'cpu', or 'cuda'")

        total_episodes = int(params.get("total_episodes", 300))
        max_steps = int(params.get("max_steps_per_episode", 120))
        rollout_min = int(params.get("rollout_min_transitions", 256))
        lr = float(params.get("learning_rate", 3e-4))
        gamma = float(params.get("gamma", 0.99))
        gae_lambda = float(params.get("gae_lambda", 0.95))
        clip_eps = float(params.get("clip_eps", 0.2))
        ppo_epochs = int(params.get("ppo_epochs", 4))
        minibatch_size = int(params.get("minibatch_size", 64))
        entropy_coef = float(params.get("entropy_coef", 0.02))
        value_coef = float(params.get("value_coef", 0.5))
        hidden_dim = int(params.get("hidden_dim", 256))
        save_interval = int(params.get("save_interval", 50))
        eval_interval = int(params.get("eval_interval", 25))
        seed = int(params.get("seed", 42))

        if not (5 <= total_episodes <= 5000):
            raise ValueError("total_episodes must be between 5 and 5000")
        if not (10 <= max_steps <= 500):
            raise ValueError("max_steps_per_episode must be between 10 and 500")
        if not (32 <= rollout_min <= 16384):
            raise ValueError("rollout_min_transitions must be between 32 and 16384")
        if not (0.0 < lr <= 0.1):
            raise ValueError("learning_rate must be in (0.0, 0.1]")
        if not (0.0 < gamma <= 1.0):
            raise ValueError("gamma must be in (0.0, 1.0]")
        if not (0.0 <= gae_lambda <= 1.0):
            raise ValueError("gae_lambda must be in [0.0, 1.0]")
        if not (0.0 < clip_eps < 1.0):
            raise ValueError("clip_eps must be in (0.0, 1.0)")
        if not (1 <= ppo_epochs <= 20):
            raise ValueError("ppo_epochs must be between 1 and 20")
        if not (16 <= minibatch_size <= 2048):
            raise ValueError("minibatch_size must be between 16 and 2048")
        if not (0.0 <= entropy_coef <= 1.0):
            raise ValueError("entropy_coef must be in [0.0, 1.0]")
        if not (0.0 < value_coef <= 5.0):
            raise ValueError("value_coef must be in (0.0, 5.0]")
        if not (32 <= hidden_dim <= 512):
            raise ValueError("hidden_dim must be between 32 and 512")
        if seed < 0:
            raise ValueError("seed must be non-negative")

        return HospitalityPPOConfig(
            model_name=raw_name,
            scenario_name=scenario_name,
            total_episodes=total_episodes,
            max_steps_per_episode=max_steps,
            rollout_min_transitions=rollout_min,
            learning_rate=lr,
            gamma=gamma,
            gae_lambda=gae_lambda,
            clip_eps=clip_eps,
            ppo_epochs=ppo_epochs,
            minibatch_size=minibatch_size,
            entropy_coef=entropy_coef,
            value_coef=value_coef,
            hidden_dim=hidden_dim,
            seed=seed,
            save_interval=save_interval,
            eval_interval=eval_interval,
            dynamic_requests=bool(params.get("dynamic_requests", True)),
            randomize_demand=bool(params.get("randomize_demand", True)),
            device=device,
            lr_schedule=lr_schedule,
            checkpoint_dir=str(self.checkpoint_dir),
        )

    def _guard_production_overwrite(self, cfg: HospitalityPPOConfig, allow_overwrite: bool) -> None:
        safe_id = sanitize_hospitality_model_name(cfg.model_name)
        if (
            safe_id == "hospitality_ppo"
            and (self.checkpoint_dir / "hospitality_ppo.pt").exists()
            and not allow_overwrite
        ):
            raise ValueError(
                "Cannot overwrite existing production checkpoint 'hospitality_ppo' without allow_overwrite=True. "
                "Choose a new training run / checkpoint name or save explicitly after training."
            )

    def start_training(self, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        raw_params = dict(params or {})
        allow_overwrite = bool(raw_params.pop("allow_overwrite", False))
        with self._lock:
            if self._training_state["status"] == "running" or (
                self._training_thread is not None and self._training_thread.is_alive()
            ):
                raise RuntimeError("A Hospitality RL training job is already running")
            cfg = self._build_config(raw_params)
            self._guard_production_overwrite(cfg, allow_overwrite)
            dev, dev_note = resolve_device(cfg.device)
            safe_id = sanitize_hospitality_model_name(cfg.model_name)
            self._stop_event.clear()
            self._training_state = {
                "domain": HOSPITALITY_DOMAIN,
                "status": "running",
                "model_id": safe_id,
                "model_name": cfg.model_name,
                "scenario_name": cfg.scenario_name,
                "device": str(dev),
                "device_note": dev_note,
                "cuda_available": torch.cuda.is_available(),
                "cuda_device_name": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
                "current_episode": 0,
                "total_episodes": cfg.total_episodes,
                "best_episode": 0,
                "progress_pct": 0.0,
                "total_timesteps": 0,
                "elapsed_sec": 0.0,
                "latest_episode": None,
                "history": [],
                "validation_summary": None,
                "eval_summary": None,
                "error": None,
                "started_at": time.time(),
                "finished_at": None,
            }

        def _worker() -> None:
            try:
                trainer = HospitalityPPOTrainer(cfg)

                def _on_episode(ep_record: dict[str, Any]) -> None:
                    with self._lock:
                        ep_num = int(ep_record["episode"])
                        self._training_state["current_episode"] = ep_num
                        self._training_state["total_timesteps"] = int(ep_record["total_timesteps"])
                        self._training_state["elapsed_sec"] = float(ep_record.get("elapsed_sec", 0.0))
                        self._training_state["progress_pct"] = round(
                            (ep_num / max(cfg.total_episodes, 1)) * 100.0, 2
                        )
                        self._training_state["latest_episode"] = ep_record
                        self._training_state["history"].append(ep_record)
                        if len(self._training_state["history"]) > 1000:
                            self._training_state["history"] = self._training_state["history"][-1000:]

                result = trainer.train(
                    progress_callback=_on_episode,
                    stop_event=self._stop_event,
                )
                stopped = bool(result.get("stopped") or self._stop_event.is_set())
                self.load_model(safe_id)
                with self._lock:
                    self._training_state["status"] = "stopped" if stopped else "completed"
                    self._training_state["best_episode"] = int(result.get("best_episode", 0))
                    self._training_state["elapsed_sec"] = float(result.get("training_time_sec", 0.0))
                    self._training_state["validation_summary"] = result.get("validation_summary")
                    self._training_state["eval_summary"] = result.get("eval_summary")
                    self._training_state["finished_at"] = time.time()
            except Exception as exc:  # pragma: no cover
                with self._lock:
                    self._training_state["status"] = "failed"
                    self._training_state["error"] = str(exc)
                    self._training_state["finished_at"] = time.time()

        self._training_thread = threading.Thread(target=_worker, daemon=True)
        self._training_thread.start()
        return self.get_status()

    def stop_training(self) -> dict[str, Any]:
        self._stop_event.set()
        thread = self._training_thread
        if thread is not None and thread.is_alive():
            thread.join(timeout=10.0)
        return self.get_status()

    def train_sync(self, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        raw_params = dict(params or {})
        allow_overwrite = bool(raw_params.pop("allow_overwrite", False))
        cfg = self._build_config(raw_params)
        self._guard_production_overwrite(cfg, allow_overwrite)
        trainer = HospitalityPPOTrainer(cfg)
        result = trainer.train()
        self.load_model(result["model_id"])
        return result

    def evaluate(
        self,
        model_id: Optional[str] = None,
        scenarios: Optional[list[str]] = None,
        seeds: Optional[list[int]] = None,
        episodes_per_scenario: int = 1,
        max_steps: int = 120,
        dynamic_requests: bool = False,
        seed: int = 1000,
    ) -> dict[str, Any]:
        resolved_id, model = self.get_loaded_model(model_id)
        summary = evaluate_hospitality_policy(
            model,
            scenarios=scenarios,
            seeds=seeds,
            episodes_per_scenario=episodes_per_scenario,
            max_steps=max_steps,
            dynamic_requests=dynamic_requests,
            seed=seed,
        )
        return {
            "domain": HOSPITALITY_DOMAIN,
            "model_id": resolved_id,
            **summary,
        }

    def _read_results_file(self) -> list[dict[str, Any]]:
        if not self.results_path.exists():
            return []
        try:
            raw = json.loads(self.results_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return []
        return raw if isinstance(raw, list) else []

    def save_result(self, result_type: str, result: dict[str, Any]) -> dict[str, Any]:
        record = dict(result)
        record["result_id"] = str(uuid.uuid4())
        record["result_type"] = result_type
        record["domain"] = HOSPITALITY_DOMAIN
        record["saved_at"] = datetime.now(timezone.utc).isoformat()
        self.results_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            records = self._read_results_file()
            records.append(record)
            fd, tmp = tempfile.mkstemp(
                prefix=f"{self.results_path.name}.", suffix=".tmp", dir=self.results_path.parent
            )
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    json.dump(records[-100:], fh, indent=2)
                    fh.flush()
                    os.fsync(fh.fileno())
                os.replace(tmp, self.results_path)
            finally:
                if os.path.exists(tmp):
                    os.unlink(tmp)
        return record

    def list_results(self) -> list[dict[str, Any]]:
        with self._lock:
            return list(reversed(self._read_results_file()))

    def get_overview(self) -> dict[str, Any]:
        """Return actual Hospitality PPO architecture, spaces, rewards, scenarios, and status."""
        default_cfg = HospitalityPPOConfig(checkpoint_dir=str(self.checkpoint_dir)).to_dict()
        weights = RewardWeights().to_dict()
        reward_descriptions = {
            "specialist_bonus": ("dispatch", "Bonus when assigned agent role matches station/request affinity."),
            "generalist_penalty": ("dispatch", "Penalty when assigning a non-specialist fallback agent."),
            "urgency_priority_weight": ("dispatch", "Weight favoring higher-priority (lower numeric priority) requests."),
            "urgency_age_weight": ("dispatch", "Weight favoring older pending requests to prevent starvation."),
            "efficiency_weight": ("dispatch", "Weight favoring shorter A* agent->station->target trip distance."),
            "station_overload_penalty": ("dispatch", "Penalty per agent exceeding target station capacity."),
            "invalid_action_penalty": ("dispatch", "Penalty if an unmasked invalid action is executed."),
            "step_penalty": ("step", "Per-step time cost encouraging faster episode completion."),
            "progress_weight": ("step", "Reward for reducing A* distance to active station or target."),
            "pickup_bonus": ("step", "One-time milestone reward when a request is picked up at a station."),
            "complete_base_bonus": ("step", "One-time reward when a customer request is delivered."),
            "complete_priority_bonus": ("step", "Extra completion bonus scaled by request priority."),
            "team_complete_bonus": ("step", "Team completion bonus when all requests in the episode finish."),
            "team_speed_bonus": ("step", "Bonus per remaining step when all requests finish early."),
            "wait_penalty": ("step", "Penalty scaled by fraction of active agents waiting."),
            "queue_penalty": ("step", "Penalty scaled by agents queued at capacity-constrained stations."),
            "congestion_penalty": ("step", "Penalty for active agents within Manhattan distance <= 2."),
            "deadlock_incident_penalty": ("step", "Penalty per newly detected wait-for deadlock incident."),
            "deadlock_step_penalty": ("step", "Per-step penalty while agents remain in a deadlock cycle."),
            "recovery_bonus": ("step", "Bonus for each successful deadlock yield/passing-bay recovery."),
            "starvation_penalty_per_req": ("step", "Penalty per aged pending request beyond threshold."),
            "starvation_cap": ("step", "Maximum starvation penalty per simulation step."),
            "starvation_age_threshold": ("config", "Pending age (steps) before starvation penalties apply."),
            "excess_idle_move_penalty": ("step", "Penalty when idle agents drift away from home positions."),
            "fairness_terminal_bonus": ("step", "Terminal bonus for balanced deliveries across agents."),
            "reward_scale": ("config", "Global scalar multiplier applied to computed step rewards."),
        }
        reward_components = [
            {
                "key": key,
                "weight": value,
                "phase": reward_descriptions.get(key, ("step", ""))[0],
                "meaning": reward_descriptions.get(key, ("step", ""))[1],
            }
            for key, value in weights.items()
        ]
        scenarios = [s.model_dump(mode="json") for s in list_hospitality_summaries()]
        status = self.get_status()
        models = self.list_models()
        return {
            "domain": HOSPITALITY_DOMAIN,
            "model_version": HOSPITALITY_MODEL_VERSION,
            "schema_version": HOSPITALITY_SCHEMA_VERSION,
            "algorithm": {
                "name": "Proximal Policy Optimization (PPO-Clip) with CTDE",
                "implementation": "Custom PyTorch ActorCritic (2-layer Tanh MLP + Orthogonal Init + Masked Categorical)",
                "actor_input_dim": OBS_DIM,
                "critic_input_dim": CRITIC_OBS_DIM,
                "action_dim": ACTION_DIM,
                "default_hidden_dim": default_cfg["hidden_dim"],
                "ctde_note": (
                    "Decentralized actor observes released state only (no future arrival leakage); "
                    "centralized critic receives 12 extra global/future-demand features during training."
                ),
                "default_hyperparameters": default_cfg,
            },
            "observation_space": {
                "actor_dim": OBS_DIM,
                "critic_dim": CRITIC_OBS_DIM,
                "dtype": "float32",
                "range": [0.0, 1.0],
                "limits": {
                    "max_agents": MAX_AGENTS,
                    "max_requests": MAX_REQUESTS,
                    "max_stations": MAX_STATIONS,
                },
                "blocks": [
                    {
                        "name": "Agent features",
                        "shape": f"{MAX_AGENTS} x {AGENT_FEAT_DIM}",
                        "dim": MAX_AGENTS * AGENT_FEAT_DIM,
                        "description": "Coordinates, role group, phase, wait/deadlock flags, A* distance to destination, proximity.",
                    },
                    {
                        "name": "Request slot features",
                        "shape": f"{MAX_REQUESTS} x {REQ_FEAT_DIM}",
                        "dim": MAX_REQUESTS * REQ_FEAT_DIM,
                        "description": "Priority, effective priority, age, status, station/target coords, A* trip length, specialist availability.",
                    },
                    {
                        "name": "Station features",
                        "shape": f"{MAX_STATIONS} x {STATION_FEAT_DIM}",
                        "dim": MAX_STATIONS * STATION_FEAT_DIM,
                        "description": "Coordinates, capacity, active/queued/inbound load, dwell steps, pending demand, total served.",
                    },
                    {
                        "name": "Pairwise dispatch features",
                        "shape": f"{MAX_AGENTS} x {MAX_REQUESTS} x {PAIR_FEAT_DIM}",
                        "dim": MAX_AGENTS * MAX_REQUESTS * PAIR_FEAT_DIM,
                        "description": "Feasibility flag, role specialist match, A* agent->station and total trip distances.",
                    },
                    {
                        "name": "Global context features",
                        "shape": f"{GLOBAL_FEAT_DIM}",
                        "dim": GLOBAL_FEAT_DIM,
                        "description": "Step progress, idle/waiting/deadlock ratios, congestion, passing bays, pending/in-flight counts.",
                    },
                    {
                        "name": "Critic-only global & future features",
                        "shape": f"{CRITIC_EXTRA_DIM}",
                        "dim": CRITIC_EXTRA_DIM,
                        "description": "Future arrivals, remaining work, cumulative deadlocks/recoveries, facility type (training critic only).",
                    },
                ],
            },
            "action_space": {
                "type": f"Discrete({ACTION_DIM})",
                "dim": ACTION_DIM,
                "dispatch_range": [0, DEFER_ACTION_IDX - 1],
                "defer_index": DEFER_ACTION_IDX,
                "encoding": "action_idx = agent_slot * MAX_REQUESTS + request_slot (0..71), or 72 = DEFER",
                "masking": (
                    "Boolean mask enables DEFER (72) at all times and only feasible (idle agent, pending released request) "
                    "pairs without duplicate assignments."
                ),
            },
            "coordination": {
                "policy_responsibility": "Sequential (agent, request) dispatch and DEFER timing over Discrete(73).",
                "engine_responsibility": (
                    "HospitalityEngine handles space-time A* routing, ReservationTable conflict avoidance, "
                    "station capacity & dwell timers, wait-for cycle deadlock detection, and passing-bay yield recovery."
                ),
            },
            "reward_components": reward_components,
            "scenarios": scenarios,
            "curriculum_splits": {
                "protocol_b_train": list(PROTOCOL_B_TRAIN_SCENARIOS),
                "protocol_b_val": list(PROTOCOL_B_VAL_SCENARIOS),
                "protocol_b_test": list(PROTOCOL_B_TEST_SCENARIOS),
                "all_maps": list(PREDEFINED_SCENARIOS),
            },
            "checkpoints": models,
            "training_status": status,
            "loaded_model_id": status.get("loaded_model_id"),
        }

    def get_analytics(
        self,
        model_id: Optional[str] = None,
        window: int = 10,
    ) -> dict[str, Any]:
        """Return persisted training history analytics without fabricating missing data."""
        win = max(1, min(int(window), 100))
        source = "none"
        resolved_model_id: Optional[str] = None
        scenario_name: Optional[str] = None
        training_status = self.get_status()
        raw_history: list[dict[str, Any]] = []
        duration_sec: Optional[float] = None
        best_episode: int = 0
        total_episodes: int = 0
        total_timesteps: int = 0

        if model_id == "__active__":
            raw_history = list(training_status.get("history") or [])
            if raw_history or training_status.get("status") != "idle":
                source = "active_training"
                resolved_model_id = training_status.get("model_id")
                scenario_name = training_status.get("scenario_name")
                duration_sec = training_status.get("elapsed_sec")
                best_episode = int(training_status.get("best_episode") or 0)
                total_episodes = int(training_status.get("total_episodes") or len(raw_history))
                total_timesteps = int(training_status.get("total_timesteps") or 0)
        elif model_id is not None:
            ckpt_path = self.resolve_model_path(model_id)
            _, payload = load_hospitality_checkpoint(ckpt_path)
            source = "checkpoint"
            resolved_model_id = ckpt_path.stem
            scenario_name = payload.get("config", {}).get("scenario_name")
            raw_history = list(payload.get("history") or [])
            best_episode = int(payload.get("best_episode") or 0)
            total_episodes = int(payload.get("total_episodes") or len(raw_history))
            total_timesteps = int(payload.get("total_timesteps") or 0)
            if raw_history and raw_history[-1].get("elapsed_sec") is not None:
                duration_sec = float(raw_history[-1]["elapsed_sec"])
        else:
            if training_status.get("history"):
                source = "active_training"
                resolved_model_id = training_status.get("model_id")
                scenario_name = training_status.get("scenario_name")
                raw_history = list(training_status["history"])
                duration_sec = training_status.get("elapsed_sec")
                best_episode = int(training_status.get("best_episode") or 0)
                total_episodes = int(training_status.get("total_episodes") or len(raw_history))
                total_timesteps = int(training_status.get("total_timesteps") or 0)
            else:
                candidate_id = training_status.get("loaded_model_id")
                if candidate_id is None:
                    compatible = [m for m in self.list_models() if m.get("compatible", True)]
                    if compatible:
                        candidate_id = str(compatible[0]["model_id"])
                if candidate_id is not None:
                    ckpt_path = self.resolve_model_path(candidate_id)
                    _, payload = load_hospitality_checkpoint(ckpt_path)
                    source = "checkpoint"
                    resolved_model_id = ckpt_path.stem
                    scenario_name = payload.get("config", {}).get("scenario_name")
                    raw_history = list(payload.get("history") or [])
                    best_episode = int(payload.get("best_episode") or 0)
                    total_episodes = int(payload.get("total_episodes") or len(raw_history))
                    total_timesteps = int(payload.get("total_timesteps") or 0)
                    if raw_history and raw_history[-1].get("elapsed_sec") is not None:
                        duration_sec = float(raw_history[-1]["elapsed_sec"])

        enriched_history: list[dict[str, Any]] = []
        rewards_window: list[float] = []
        all_rewards: list[float] = []
        all_completions: list[float] = []

        for rec in raw_history:
            item = dict(rec)
            rew = rec.get("episode_reward")
            if rew is not None:
                rew_f = float(rew)
                all_rewards.append(rew_f)
                rewards_window.append(rew_f)
                if len(rewards_window) > win:
                    rewards_window.pop(0)
                item["moving_average_reward"] = round(sum(rewards_window) / len(rewards_window), 3)
            comp = rec.get("completion_rate")
            if comp is not None:
                all_completions.append(float(comp))
            enriched_history.append(item)

        summary: Optional[dict[str, Any]] = None
        if enriched_history:
            latest = enriched_history[-1]
            full_successes = sum(1 for c in all_completions if c >= 100.0)
            summary = {
                "recorded_episodes": len(enriched_history),
                "total_episodes": total_episodes or len(enriched_history),
                "current_episode": int(latest.get("episode", len(enriched_history))),
                "best_episode": best_episode,
                "total_timesteps": total_timesteps or int(latest.get("total_timesteps", 0)),
                "best_reward": round(max(all_rewards), 3) if all_rewards else None,
                "average_reward": round(sum(all_rewards) / len(all_rewards), 3) if all_rewards else None,
                "avg_completion_rate": round(sum(all_completions) / len(all_completions), 2)
                if all_completions
                else None,
                "full_completion_rate": round((full_successes / len(all_completions)) * 100.0, 2)
                if all_completions
                else None,
                "latest_completion_rate": latest.get("completion_rate"),
                "training_duration_sec": round(float(duration_sec), 2)
                if duration_sec is not None
                else latest.get("elapsed_sec"),
                "latest_episode": latest,
            }

        return {
            "domain": HOSPITALITY_DOMAIN,
            "source": source,
            "model_id": resolved_model_id,
            "scenario_name": scenario_name,
            "moving_average_window": win,
            "summary": summary,
            "history": enriched_history,
            "available_metrics": [
                "episode_reward",
                "moving_average_reward",
                "policy_loss",
                "value_loss",
                "entropy",
                "episode_length",
                "completion_rate",
                "elapsed_sec",
            ]
            if enriched_history
            else [],
            "unavailable_metrics": [
                {
                    "metric": "approx_kl / clip_fraction",
                    "reason": "Not recorded by HospitalityPPOTrainer.",
                },
                {
                    "metric": "pre_update_losses",
                    "reason": "Policy loss, value loss, and entropy remain 0.0 on early episodes until rollout_min_transitions triggers a PPO update.",
                },
            ],
            "metric_notes": {
                "moving_average_reward": f"Computed as causal {win}-episode rolling mean of recorded episode_reward values.",
                "completion_rate": "Recorded directly per episode (0-100%); full_completion_rate is % of episodes reaching 100% completion.",
            },
        }


_DEFAULT_HOSPITALITY_RL_SERVICE = HospitalityRLService()


def get_hospitality_rl_service() -> HospitalityRLService:
    return _DEFAULT_HOSPITALITY_RL_SERVICE
