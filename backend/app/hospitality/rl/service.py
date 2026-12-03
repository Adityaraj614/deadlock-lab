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

from app.hospitality.rl.actions import ACTION_DIM
from app.hospitality.rl.observations import CRITIC_OBS_DIM, OBS_DIM
from app.hospitality.rl.policy import (
    DEFAULT_HOSPITALITY_CHECKPOINT_DIR,
    HOSPITALITY_DOMAIN,
    HOSPITALITY_SCHEMA_VERSION,
    HospitalityPolicyRunner,
    HospitalityPPOConfig,
    load_hospitality_checkpoint,
    sanitize_hospitality_model_name,
    save_hospitality_checkpoint,
)
from app.hospitality.rl.trainer import (
    HospitalityPPOTrainer,
    evaluate_hospitality_policy,
    resolve_training_scenarios,
)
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
        safe_target = sanitize_hospitality_model_name(new_name)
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
        return HospitalityPPOConfig(
            model_name=str(params.get("model_name") or "hospitality_ppo"),
            scenario_name=str(params.get("scenario_name") or "protocol_b_train"),
            total_episodes=int(params.get("total_episodes", 300)),
            max_steps_per_episode=int(params.get("max_steps_per_episode", 120)),
            rollout_min_transitions=int(params.get("rollout_min_transitions", 256)),
            learning_rate=float(params.get("learning_rate", 3e-4)),
            gamma=float(params.get("gamma", 0.99)),
            gae_lambda=float(params.get("gae_lambda", 0.95)),
            clip_eps=float(params.get("clip_eps", 0.2)),
            ppo_epochs=int(params.get("ppo_epochs", 4)),
            minibatch_size=int(params.get("minibatch_size", 64)),
            entropy_coef=float(params.get("entropy_coef", 0.02)),
            value_coef=float(params.get("value_coef", 0.5)),
            hidden_dim=int(params.get("hidden_dim", 256)),
            seed=int(params.get("seed", 42)),
            save_interval=int(params.get("save_interval", 50)),
            eval_interval=int(params.get("eval_interval", 25)),
            dynamic_requests=bool(params.get("dynamic_requests", True)),
            randomize_demand=bool(params.get("randomize_demand", True)),
            device=str(params.get("device", "auto")),
            lr_schedule=str(params.get("lr_schedule", "linear")),
            checkpoint_dir=str(self.checkpoint_dir),
        )

    def start_training(self, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        with self._lock:
            if self._training_state["status"] == "running" or (
                self._training_thread is not None and self._training_thread.is_alive()
            ):
                raise RuntimeError("A Hospitality RL training job is already running")
            cfg = self._build_config(params or {})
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
            thread.join(timeout=5.0)
        return self.get_status()

    def train_sync(self, params: Optional[dict[str, Any]] = None) -> dict[str, Any]:
        cfg = self._build_config(params or {})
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


_DEFAULT_HOSPITALITY_RL_SERVICE = HospitalityRLService()


def get_hospitality_rl_service() -> HospitalityRLService:
    return _DEFAULT_HOSPITALITY_RL_SERVICE
