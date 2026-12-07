"""Background experiment lifecycle, model registry, and live telemetry for Drone Lab."""

from __future__ import annotations

import json
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import torch
from fastapi import HTTPException

from app.drone.experiments.schemas import (
    CreateExperimentRequest,
    EvaluateExperimentRequest,
    UpdateExperimentRequest,
)
from app.drone.experiments.storage import DEFAULT_EXPERIMENTS_PATH, DroneExperimentStore
from app.drone.rl.ppo import (
    DEFAULT_DRONE_CHECKPOINT_DIR,
    DRONE_RL_DOMAIN,
    DronePPOConfig,
    DronePPOTrainer,
    aggregate_evaluation_runs,
    load_drone_checkpoint,
    run_single_drone_episode,
    sanitize_drone_model_name,
    save_drone_checkpoint,
)
from app.drone.services import environment_store, mission_store
from app.drone.simulation.show_formations import clamp_drone_count
from app.rl.ppo import resolve_device

_PROJECT_ROOT = Path(__file__).resolve().parents[4]
_DRONE_SHOWS_PATH = _PROJECT_ROOT / "configs" / "drone_shows.json"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _load_drone_show_by_id(show_id: str) -> dict[str, Any]:
    if not _DRONE_SHOWS_PATH.exists():
        raise HTTPException(status_code=404, detail=f"Drone show '{show_id}' not found")
    try:
        data = json.loads(_DRONE_SHOWS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=500, detail=f"Drone show storage unreadable: {exc}") from exc
    record = data.get(show_id) if isinstance(data, dict) else None
    if not isinstance(record, dict):
        raise HTTPException(status_code=404, detail=f"Drone show '{show_id}' not found")
    return record


class _RuntimeJob:
    """In-memory execution handles & live telemetry for an active experiment."""

    def __init__(self, experiment_id: str) -> None:
        self.experiment_id = experiment_id
        self.lock = threading.RLock()
        self.pause_event = threading.Event()
        self.stop_event = threading.Event()
        self.thread: Optional[threading.Thread] = None
        self.live_frame: Optional[dict[str, Any]] = None
        self.current_episode: int = 0
        self.total_episodes: int = 0
        self.current_reward: Optional[float] = None
        self.best_reward: Optional[float] = None
        self.progress_pct: float = 0.0
        self.phase_label: str = "ready"
        self.training_history: list[dict[str, Any]] = []


class DroneExperimentService:
    """Thread-safe coordinator for Drone Show & Mission experiments and checkpoints."""

    def __init__(
        self,
        store: Optional[DroneExperimentStore] = None,
        checkpoint_dir: Optional[Path] = None,
        default_step_delay: float = 0.02,
    ) -> None:
        self.store = store or DroneExperimentStore(DEFAULT_EXPERIMENTS_PATH)
        self.checkpoint_dir = Path(checkpoint_dir or DEFAULT_DRONE_CHECKPOINT_DIR)
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        self.default_step_delay = max(0.0, float(default_step_delay))
        self._lock = threading.RLock()
        self._jobs: dict[str, _RuntimeJob] = {}
        self.store.reconcile_interrupted(_now_iso())

    def _resolve_target(self, track: str, env_id: str, target_id: str) -> tuple[dict[str, Any], dict[str, Any], int]:
        environment = environment_store.get_environment(env_id)
        if track == "show":
            show = _load_drone_show_by_id(target_id)
            formations = show.get("formations") or show.get("timeline") or []
            if not formations:
                raise HTTPException(status_code=400, detail=f"Drone show '{show.get('name', target_id)}' has no formations.")
            fleet_size = max(
                clamp_drone_count(f.get("count", f.get("droneCount", 8)), 8)
                for f in formations
            )
            return environment, show, fleet_size
        mission = mission_store.get_mission(target_id)
        if mission.get("environmentId") and mission.get("environmentId") != env_id:
            raise HTTPException(
                status_code=400,
                detail=f"Mission '{mission.get('name', target_id)}' references environment '{mission.get('environmentId')}', not '{env_id}'.",
            )
        fleet_size = len(mission.get("drones") or [])
        if fleet_size <= 0:
            raise HTTPException(status_code=400, detail=f"Mission '{mission.get('name', target_id)}' has no drones.")
        return environment, mission, fleet_size

    def list_models(self, track: Optional[str] = None) -> list[dict[str, Any]]:
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        models: list[dict[str, Any]] = []
        seen: set[str] = set()
        for meta_path in sorted(
            self.checkpoint_dir.glob("*.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        ):
            try:
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                continue
            if meta.get("domain") != DRONE_RL_DOMAIN:
                continue
            if track and meta.get("track") != track:
                continue
            model_id = str(meta.get("model_id") or meta_path.stem)
            ckpt_path = self.checkpoint_dir / f"{model_id}.pt"
            if not ckpt_path.exists():
                continue
            seen.add(model_id)
            meta["model_id"] = model_id
            meta["checkpoint_path"] = str(ckpt_path)
            models.append(meta)

        for ckpt_path in sorted(
            self.checkpoint_dir.glob("*.pt"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        ):
            model_id = ckpt_path.stem
            if model_id in seen:
                continue
            try:
                _, payload = load_drone_checkpoint(ckpt_path, expected_track=track)
            except Exception:
                continue
            models.append({
                "domain": DRONE_RL_DOMAIN,
                "track": payload.get("track"),
                "model_id": model_id,
                "model_name": payload.get("config", {}).get("model_name", model_id),
                "episode": int(payload.get("episode", 0)),
                "best_episode": int(payload.get("best_episode", 0)),
                "total_episodes": int(payload.get("total_episodes", 0)),
                "total_timesteps": int(payload.get("total_timesteps", 0)),
                "checkpoint_path": str(ckpt_path),
                "eval_summary": payload.get("eval_summary", {}),
            })
        return models

    def resolve_model_path(self, model_id: str, *, expected_track: Optional[str] = None) -> Path:
        safe_id = sanitize_drone_model_name(model_id)
        ckpt_path = self.checkpoint_dir / f"{safe_id}.pt"
        if not ckpt_path.exists():
            raise HTTPException(status_code=404, detail=f"Drone RL checkpoint '{model_id}' not found.")
        try:
            load_drone_checkpoint(ckpt_path, expected_track=expected_track)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return ckpt_path

    def get_model_metadata(self, model_id: str) -> dict[str, Any]:
        ckpt_path = self.resolve_model_path(model_id)
        safe_id = ckpt_path.stem
        meta_path = self.checkpoint_dir / f"{safe_id}.json"
        if meta_path.exists():
            try:
                return json.loads(meta_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                pass
        _, payload = load_drone_checkpoint(ckpt_path)
        return {
            "domain": DRONE_RL_DOMAIN,
            "track": payload.get("track"),
            "model_id": safe_id,
            "model_name": payload.get("config", {}).get("model_name", safe_id),
            "episode": payload.get("episode", 0),
            "total_timesteps": payload.get("total_timesteps", 0),
            "eval_summary": payload.get("eval_summary", {}),
        }

    def save_model_as(self, source_model_id: str, new_name: str) -> dict[str, Any]:
        ckpt_path = self.resolve_model_path(source_model_id)
        safe_target = sanitize_drone_model_name(new_name)
        model, payload = load_drone_checkpoint(ckpt_path)
        raw_cfg = dict(payload.get("config") or {})
        raw_cfg["model_name"] = new_name.strip() or safe_target
        raw_cfg["checkpoint_dir"] = str(self.checkpoint_dir)
        cfg = DronePPOConfig(**{k: v for k, v in raw_cfg.items() if k in DronePPOConfig.__dataclass_fields__})
        save_drone_checkpoint(
            model,
            None,
            cfg,
            int(payload.get("episode", 0)),
            int(payload.get("total_timesteps", 0)),
            list(payload.get("history") or []),
            eval_summary=payload.get("eval_summary") or {},
            filename_override=safe_target,
            device_used=str(payload.get("device", "cpu")),
            best_episode=int(payload.get("best_episode", payload.get("episode", 0))),
            experiment_id=payload.get("experiment_id"),
            optimizer_state_dict_override=payload.get("optimizer_state_dict"),
        )
        return self.get_model_metadata(safe_target)

    def delete_model(self, model_id: str) -> dict[str, str]:
        ckpt_path = self.resolve_model_path(model_id)
        safe_id = ckpt_path.stem
        meta_path = self.checkpoint_dir / f"{safe_id}.json"
        ckpt_path.unlink(missing_ok=True)
        meta_path.unlink(missing_ok=True)
        return {"message": f"Model '{safe_id}' deleted"}

    def create_experiment(self, req: CreateExperimentRequest) -> dict[str, Any]:
        environment, target, fleet_size = self._resolve_target(req.track, req.environmentId, req.targetId)

        source_model_id: Optional[str] = None
        if req.algorithm == "ppo" and req.ppoMode in ("continue", "evaluate"):
            candidate = (req.sourceModelId or req.evaluation.modelId or "").strip()
            ckpt_path = self.resolve_model_path(candidate, expected_track=req.track)
            source_model_id = ckpt_path.stem

        exp_id = f"exp_{req.track}_{uuid.uuid4().hex[:10]}"
        now = _now_iso()
        default_name = f"{environment.get('name', req.environmentId)} · {target.get('name', req.targetId)} · {req.algorithm.upper()} · seed {req.seed}"
        exp_name = (req.name or "").strip() or default_name

        reward_cfg = (
            req.showRewards.model_dump()
            if req.track == "show"
            else req.missionRewards.model_dump()
        )
        model_name = (req.modelName or "").strip() or f"{req.track}_{sanitize_drone_model_name(exp_name)}_{exp_id[-6:]}"

        record: dict[str, Any] = {
            "experimentId": exp_id,
            "name": exp_name,
            "track": req.track,
            "environmentId": req.environmentId,
            "environmentName": environment.get("name", req.environmentId),
            "targetId": req.targetId,
            "targetName": target.get("name", req.targetId),
            "targetType": "Show" if req.track == "show" else target.get("type", "Search & Rescue"),
            "placementMode": req.placementMode,
            "fleetSize": fleet_size,
            "algorithm": req.algorithm,
            "mode": req.mode,
            "ppoMode": req.ppoMode if req.algorithm == "ppo" else None,
            "seed": req.seed,
            "conditions": req.conditions,
            "modelName": model_name if req.algorithm == "ppo" else None,
            "sourceModelId": source_model_id,
            "parentExperimentId": req.parentExperimentId,
            "configuration": {
                "ppo": req.ppo.model_dump(),
                "evaluation": req.evaluation.model_dump(),
            },
            "rewardConfiguration": reward_cfg if req.algorithm == "ppo" else None,
            "status": "created",
            "createdAt": now,
            "updatedAt": now,
            "startedAt": None,
            "completedAt": None,
            "trainingHistory": [],
            "evaluationRuns": [],
            "metrics": None,
            "baselineComparison": None,
            "checkpointRef": (
                {"modelId": source_model_id, "checkpointPath": str(self.checkpoint_dir / f"{source_model_id}.pt")}
                if source_model_id
                else None
            ),
            "device": str(resolve_device(req.ppo.device)[0]) if req.algorithm == "ppo" else "cpu",
            "error": None,
        }
        self.store.save(record)
        if req.autoStart:
            return self.start_experiment(exp_id)
        return record

    def update_experiment(self, exp_id: str, req: UpdateExperimentRequest) -> dict[str, Any]:
        with self._lock:
            rec = self.get_experiment(exp_id)
            if rec["status"] in ("queued", "initializing", "running", "paused"):
                raise HTTPException(
                    status_code=409,
                    detail="Cannot edit experiment configuration while running or paused.",
                )
            has_config_changes = any(
                val is not None
                for val in (req.placementMode, req.seed, req.ppo, req.showRewards, req.missionRewards, req.evaluation)
            )
            if has_config_changes and rec["status"] != "created":
                raise HTTPException(
                    status_code=409,
                    detail="Configuration can only be edited when experiment status is 'created'. Reset it or create a new experiment.",
                )
            patch: dict[str, Any] = {"updatedAt": _now_iso()}
            if req.name is not None and req.name.strip():
                patch["name"] = req.name.strip()
            if req.placementMode is not None:
                patch["placementMode"] = req.placementMode
            if req.seed is not None:
                patch["seed"] = req.seed
            cfg = dict(rec.get("configuration") or {})
            if req.ppo is not None:
                cfg["ppo"] = req.ppo.model_dump()
                patch["configuration"] = cfg
            if req.evaluation is not None:
                cfg["evaluation"] = req.evaluation.model_dump()
                patch["configuration"] = cfg
            if rec["track"] == "show" and req.showRewards is not None:
                patch["rewardConfiguration"] = req.showRewards.model_dump()
            if rec["track"] == "mission" and req.missionRewards is not None:
                patch["rewardConfiguration"] = req.missionRewards.model_dump()
            updated = self.store.update(exp_id, patch)
            if updated is None:
                raise HTTPException(status_code=404, detail=f"Experiment '{exp_id}' not found.")
            return updated

    def list_experiments(self, *, track: Optional[str] = None, status: Optional[str] = None) -> list[dict[str, Any]]:
        records = self.store.list(track=track, status=status)
        with self._lock:
            for rec in records:
                job = self._jobs.get(rec["experimentId"])
                if job is not None:
                    with job.lock:
                        rec["liveProgressPct"] = job.progress_pct
                        rec["currentEpisode"] = job.current_episode
                        rec["totalEpisodes"] = job.total_episodes
        return records

    def get_experiment(self, exp_id: str) -> dict[str, Any]:
        rec = self.store.get(exp_id)
        if rec is None:
            raise HTTPException(status_code=404, detail=f"Experiment '{exp_id}' not found.")
        return rec

    def delete_experiment(self, exp_id: str) -> dict[str, str]:
        rec = self.get_experiment(exp_id)
        if rec["status"] in ("queued", "initializing", "running", "paused"):
            raise HTTPException(status_code=409, detail="Stop or cancel the active experiment before deleting it.")
        with self._lock:
            self._jobs.pop(exp_id, None)
        self.store.delete(exp_id)
        return {"message": f"Experiment '{exp_id}' deleted"}

    def start_experiment(
        self,
        exp_id: str,
        *,
        step_delay: Optional[float] = None,
    ) -> dict[str, Any]:
        with self._lock:
            rec = self.get_experiment(exp_id)
            if rec["status"] in ("queued", "initializing", "running", "paused"):
                raise HTTPException(
                    status_code=409,
                    detail=f"Experiment '{exp_id}' cannot be started from status '{rec['status']}'.",
                )
            if rec["status"] == "completed":
                raise HTTPException(
                    status_code=409,
                    detail="Experiment is already completed. Use reset or evaluate, or create a new experiment.",
                )

            environment, target, _ = self._resolve_target(
                rec["track"], rec["environmentId"], rec["targetId"]
            )
            job = _RuntimeJob(exp_id)
            self._jobs[exp_id] = job
            rec["status"] = "queued"
            rec["error"] = None
            rec["startedAt"] = _now_iso()
            rec["updatedAt"] = rec["startedAt"]
            self.store.save(rec)

        delay = self.default_step_delay if step_delay is None else max(0.0, float(step_delay))
        thread = threading.Thread(
            target=self._run_experiment_worker,
            args=(exp_id, environment, target, job, delay),
            name=f"drone-exp-{exp_id[-8:]}",
            daemon=True,
        )
        with job.lock:
            job.thread = thread
        thread.start()
        return self.get_experiment(exp_id)

    def _update_record(self, exp_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        stamped = {**patch, "updatedAt": _now_iso()}
        updated = self.store.update(exp_id, stamped)
        if updated is None:
            raise HTTPException(status_code=404, detail=f"Experiment '{exp_id}' not found.")
        return updated

    def _run_experiment_worker(
        self,
        exp_id: str,
        environment: dict[str, Any],
        target: dict[str, Any],
        job: _RuntimeJob,
        step_delay: float,
    ) -> None:
        try:
            rec = self.get_experiment(exp_id)
            self._update_record(exp_id, {"status": "initializing"})
            with job.lock:
                job.phase_label = "initializing"

            track = rec["track"]
            alg = rec["algorithm"]
            ppo_mode = rec.get("ppoMode")
            cfg_ppo = rec["configuration"]["ppo"]
            cfg_eval = rec["configuration"]["evaluation"]
            reward_cfg = rec.get("rewardConfiguration") or {}
            placement = rec.get("placementMode") or "auto"

            self._update_record(exp_id, {"status": "running"})

            eval_runs: list[dict[str, Any]] = []
            agg_metrics: dict[str, Any] = {}
            checkpoint_ref = rec.get("checkpointRef")
            training_history: list[dict[str, Any]] = list(rec.get("trainingHistory") or [])
            baseline_comp: Optional[dict[str, Any]] = None

            if alg == "baseline":
                n_runs = max(1, int(cfg_eval.get("runs", 1)))
                eval_seed = int(cfg_eval.get("seed", rec["seed"]))
                max_steps = int(cfg_eval.get("maxSteps", 240))
                with job.lock:
                    job.total_episodes = n_runs
                    job.phase_label = "baseline_simulation"

                for r_idx in range(n_runs):
                    if job.stop_event.is_set():
                        break

                    def _on_step(frame: dict[str, Any]) -> None:
                        with job.lock:
                            job.live_frame = frame
                            job.current_episode = r_idx + 1
                            m = frame.get("metrics") or {}
                            prog = m.get("showProgress") if track == "show" else m.get("missionProgress")
                            base_pct = (r_idx / max(1, n_runs)) * 100.0
                            ep_pct = (float(prog or 0.0) / max(1, n_runs))
                            job.progress_pct = round(min(99.0, base_pct + ep_pct), 1)
                            job.current_reward = m.get("episodeReward")

                    run_res = run_single_drone_episode(
                        track=track,
                        environment=environment,
                        target_record=target,
                        algorithm="baseline",
                        seed=eval_seed + r_idx,
                        max_steps=max_steps,
                        placement_mode=placement,
                        reward_config=reward_cfg,
                        step_callback=_on_step,
                        pause_event=job.pause_event,
                        stop_event=job.stop_event,
                        step_delay=step_delay if r_idx == 0 else 0.0,
                    )
                    if job.stop_event.is_set():
                        break
                    eval_runs.append({k: v for k, v in run_res.items() if k != "finalState"})
                    with job.lock:
                        job.live_frame = run_res["finalState"]
                        rew = float(run_res["metrics"].get("episodeReward", 0.0))
                        job.current_reward = rew
                        job.best_reward = rew if job.best_reward is None else max(job.best_reward, rew)

                if job.stop_event.is_set():
                    self._update_record(exp_id, {"status": "cancelled", "completedAt": _now_iso()})
                    return

                agg_metrics = aggregate_evaluation_runs(track, eval_runs)

            elif alg == "ppo":
                model_obj = None
                device_obj, _ = resolve_device(str(cfg_ppo.get("device", "auto")))

                if ppo_mode in ("train", "continue"):
                    resume_path: Optional[Path] = None
                    parent_model_id: Optional[str] = rec.get("sourceModelId")
                    if ppo_mode == "continue":
                        if not parent_model_id:
                            raise ValueError("Continue training requires a source checkpoint.")
                        resume_path = self.resolve_model_path(parent_model_id, expected_track=track)

                    total_eps = int(cfg_ppo.get("episodes", 30))
                    with job.lock:
                        job.total_episodes = total_eps
                        job.phase_label = "training"

                    ppo_cfg = DronePPOConfig(
                        model_name=str(rec.get("modelName") or f"{track}_ppo_{exp_id[-6:]}"),
                        track=track,
                        environment_id=rec["environmentId"],
                        target_id=rec["targetId"],
                        placement_mode=placement,
                        total_episodes=total_eps,
                        max_steps_per_episode=int(cfg_ppo.get("maxSteps", 180)),
                        learning_rate=float(cfg_ppo.get("learningRate", 3e-4)),
                        gamma=float(cfg_ppo.get("gamma", 0.99)),
                        gae_lambda=float(cfg_ppo.get("gaeLambda", 0.95)),
                        clip_eps=float(cfg_ppo.get("clipEps", 0.2)),
                        ppo_epochs=int(cfg_ppo.get("ppoEpochs", 4)),
                        minibatch_size=int(cfg_ppo.get("minibatchSize", 64)),
                        entropy_coef=float(cfg_ppo.get("entropyCoef", 0.01)),
                        value_coef=float(cfg_ppo.get("valueCoef", 0.5)),
                        hidden_dim=int(cfg_ppo.get("hiddenDim", 128)),
                        seed=int(rec["seed"]),
                        save_interval=int(cfg_ppo.get("checkpointInterval", 10)),
                        device=str(cfg_ppo.get("device", "auto")),
                        checkpoint_dir=str(self.checkpoint_dir),
                        reward_config=dict(reward_cfg),
                        parent_model_id=parent_model_id,
                        parent_experiment_id=rec.get("parentExperimentId"),
                    )
                    trainer = DronePPOTrainer(
                        ppo_cfg,
                        environment,
                        target,
                        resume_checkpoint_path=resume_path,
                    )

                    def _on_episode(ep_rec: dict[str, Any]) -> None:
                        with job.lock:
                            job.current_episode = int(ep_rec["local_episode"])
                            job.current_reward = float(ep_rec["episode_reward"])
                            job.best_reward = (
                                job.current_reward
                                if job.best_reward is None
                                else max(job.best_reward, job.current_reward)
                            )
                            job.progress_pct = round(
                                (job.current_episode / max(1, total_eps)) * 90.0, 1
                            )
                            job.training_history.append(ep_rec)
                            if len(job.training_history) > 1000:
                                job.training_history = job.training_history[-1000:]

                    def _on_frame(frame: dict[str, Any]) -> None:
                        with job.lock:
                            job.live_frame = frame

                    train_res = trainer.train(
                        experiment_id=exp_id,
                        progress_callback=_on_episode,
                        live_frame_callback=_on_frame,
                        pause_event=job.pause_event,
                        stop_event=job.stop_event,
                    )
                    training_history = list(train_res["history"])
                    checkpoint_ref = {
                        "modelId": train_res["model_id"],
                        "modelName": train_res["model_name"],
                        "checkpointPath": train_res["checkpoint_path"],
                        "bestEpisode": train_res["best_episode"],
                        "bestReward": train_res["best_reward"],
                        "totalTimesteps": train_res["total_timesteps"],
                        "parentModelId": parent_model_id,
                    }
                    if job.stop_event.is_set() or train_res.get("stopped"):
                        self._update_record(
                            exp_id,
                            {
                                "status": "cancelled",
                                "trainingHistory": training_history,
                                "checkpointRef": checkpoint_ref,
                                "completedAt": _now_iso(),
                            },
                        )
                        return

                    model_obj = trainer.model
                    device_obj = trainer.device
                else:
                    # Evaluate existing model
                    model_id = rec.get("sourceModelId") or cfg_eval.get("modelId")
                    if not model_id:
                        raise ValueError("Evaluation mode requires a trained checkpoint model.")
                    ckpt_path = self.resolve_model_path(model_id, expected_track=track)
                    model_obj, payload = load_drone_checkpoint(
                        ckpt_path, expected_track=track, device=device_obj
                    )
                    training_history = list(payload.get("history") or [])
                    checkpoint_ref = {
                        "modelId": ckpt_path.stem,
                        "modelName": payload.get("config", {}).get("model_name", ckpt_path.stem),
                        "checkpointPath": str(ckpt_path),
                        "bestEpisode": payload.get("best_episode"),
                        "totalTimesteps": payload.get("total_timesteps"),
                    }

                # Evaluation runs (no weight updates)
                n_runs = max(1, int(cfg_eval.get("runs", 3)))
                eval_seed = int(cfg_eval.get("seed", 1000))
                max_steps = int(cfg_eval.get("maxSteps", 240))
                with job.lock:
                    job.phase_label = "evaluating"
                    if ppo_mode == "evaluate":
                        job.total_episodes = n_runs

                for r_idx in range(n_runs):
                    if job.stop_event.is_set():
                        break

                    def _on_eval_step(frame: dict[str, Any]) -> None:
                        with job.lock:
                            job.live_frame = frame
                            m = frame.get("metrics") or {}
                            prog = m.get("showProgress") if track == "show" else m.get("missionProgress")
                            rew_val = m.get("episodeReward")
                            if rew_val is not None:
                                job.current_reward = float(rew_val)
                            if ppo_mode == "evaluate":
                                job.current_episode = r_idx + 1
                                base_pct = (r_idx / max(1, n_runs)) * 100.0
                                ep_pct = float(prog or 0.0) / max(1, n_runs)
                                job.progress_pct = round(min(99.0, base_pct + ep_pct), 1)
                            else:
                                eval_frac = (r_idx + (float(prog or 0.0) / 100.0)) / max(1, n_runs)
                                job.progress_pct = round(min(99.0, 90.0 + eval_frac * 9.0), 1)

                    run_res = run_single_drone_episode(
                        track=track,
                        environment=environment,
                        target_record=target,
                        algorithm="ppo",
                        seed=eval_seed + r_idx,
                        max_steps=max_steps,
                        placement_mode=placement,
                        reward_config=reward_cfg,
                        model=model_obj,
                        device=device_obj,
                        step_callback=_on_eval_step,
                        pause_event=job.pause_event,
                        stop_event=job.stop_event,
                        step_delay=step_delay if r_idx == 0 else 0.0,
                    )
                    if job.stop_event.is_set():
                        break
                    eval_runs.append({k: v for k, v in run_res.items() if k != "finalState"})
                    with job.lock:
                        job.live_frame = run_res["finalState"]
                        rew = float(run_res["metrics"].get("episodeReward", 0.0))
                        job.current_reward = rew
                        if job.best_reward is None:
                            job.best_reward = rew

                if job.stop_event.is_set():
                    self._update_record(
                        exp_id,
                        {
                            "status": "cancelled",
                            "trainingHistory": training_history,
                            "checkpointRef": checkpoint_ref,
                            "completedAt": _now_iso(),
                        },
                    )
                    return

                agg_metrics = aggregate_evaluation_runs(track, eval_runs)

                # Update checkpoint metadata with evaluation summary (never alter weights on evaluate)
                if checkpoint_ref and checkpoint_ref.get("checkpointPath"):
                    try:
                        ckpt_p = Path(checkpoint_ref["checkpointPath"])
                        if ppo_mode in ("train", "continue"):
                            _, payload = load_drone_checkpoint(ckpt_p, expected_track=track)
                            raw_cfg = dict(payload.get("config") or {})
                            raw_cfg["checkpoint_dir"] = str(self.checkpoint_dir)
                            cfg_obj = DronePPOConfig(
                                **{k: v for k, v in raw_cfg.items() if k in DronePPOConfig.__dataclass_fields__}
                            )
                            save_drone_checkpoint(
                                model_obj,
                                None,
                                cfg_obj,
                                int(payload.get("episode", 0)),
                                int(payload.get("total_timesteps", 0)),
                                list(payload.get("history") or training_history),
                                eval_summary=agg_metrics,
                                filename_override=ckpt_p.stem,
                                device_used=str(device_obj),
                                best_episode=int(payload.get("best_episode", 0)),
                                experiment_id=exp_id,
                                optimizer_state_dict_override=payload.get("optimizer_state_dict"),
                            )
                        else:
                            meta_p = ckpt_p.with_suffix(".json")
                            if meta_p.exists():
                                meta_obj = json.loads(meta_p.read_text(encoding="utf-8"))
                                meta_obj["eval_summary"] = agg_metrics
                                meta_obj["updated_at"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                                meta_p.write_text(json.dumps(meta_obj, indent=2), encoding="utf-8")
                    except Exception:
                        pass

                # Optional baseline comparison under identical seeds & conditions
                if cfg_eval.get("compareBaseline"):
                    base_runs: list[dict[str, Any]] = []
                    for r_idx in range(n_runs):
                        if job.stop_event.is_set():
                            break
                        b_res = run_single_drone_episode(
                            track=track,
                            environment=environment,
                            target_record=target,
                            algorithm="baseline",
                            seed=eval_seed + r_idx,
                            max_steps=max_steps,
                            placement_mode=placement,
                            reward_config=reward_cfg,
                            pause_event=job.pause_event,
                            stop_event=job.stop_event,
                            step_delay=0.0,
                        )
                        if job.stop_event.is_set():
                            break
                        base_runs.append({k: v for k, v in b_res.items() if k != "finalState"})
                    if job.stop_event.is_set():
                        self._update_record(
                            exp_id,
                            {
                                "status": "cancelled",
                                "trainingHistory": training_history,
                                "evaluationRuns": eval_runs,
                                "metrics": agg_metrics,
                                "checkpointRef": checkpoint_ref,
                                "completedAt": _now_iso(),
                            },
                        )
                        return
                    if base_runs:
                        baseline_comp = {
                            "metrics": aggregate_evaluation_runs(track, base_runs),
                            "runs": base_runs,
                        }

            with job.lock:
                job.progress_pct = 100.0
                job.phase_label = "completed"

            self._update_record(
                exp_id,
                {
                    "status": "completed",
                    "completedAt": _now_iso(),
                    "trainingHistory": training_history,
                    "evaluationRuns": eval_runs,
                    "metrics": agg_metrics,
                    "baselineComparison": baseline_comp,
                    "checkpointRef": checkpoint_ref,
                    "error": None,
                },
            )
        except Exception as exc:
            with job.lock:
                job.phase_label = "failed"
            if self.store.get(exp_id) is not None:
                self._update_record(
                    exp_id,
                    {
                        "status": "failed",
                        "completedAt": _now_iso(),
                        "error": f"{type(exc).__name__}: {exc}",
                    },
                )

    def pause_experiment(self, exp_id: str) -> dict[str, Any]:
        with self._lock:
            rec = self.get_experiment(exp_id)
            if rec["status"] != "running":
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot pause experiment from status '{rec['status']}'.",
                )
            job = self._jobs.get(exp_id)
            if job is None:
                raise HTTPException(status_code=409, detail="Active execution handle not found.")
            job.pause_event.set()
            return self._update_record(exp_id, {"status": "paused"})

    def resume_experiment(self, exp_id: str) -> dict[str, Any]:
        with self._lock:
            rec = self.get_experiment(exp_id)
            if rec["status"] != "paused":
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot resume experiment from status '{rec['status']}'.",
                )
            job = self._jobs.get(exp_id)
            if job is None:
                raise HTTPException(status_code=409, detail="Active execution handle not found.")
            job.pause_event.clear()
            return self._update_record(exp_id, {"status": "running"})

    def stop_experiment(self, exp_id: str) -> dict[str, Any]:
        job: Optional[_RuntimeJob]
        with self._lock:
            rec = self.get_experiment(exp_id)
            if rec["status"] not in ("queued", "initializing", "running", "paused"):
                raise HTTPException(
                    status_code=409,
                    detail=f"Cannot stop experiment from status '{rec['status']}'.",
                )
            job = self._jobs.get(exp_id)
            if job is not None:
                job.stop_event.set()
                job.pause_event.clear()

        if job is not None and job.thread is not None and job.thread.is_alive():
            job.thread.join(timeout=3.0)

        rec = self.get_experiment(exp_id)
        if rec["status"] in ("queued", "initializing", "running", "paused"):
            rec = self._update_record(exp_id, {"status": "cancelled", "completedAt": _now_iso()})
        return rec

    def reset_experiment(self, exp_id: str) -> dict[str, Any]:
        rec = self.get_experiment(exp_id)
        if rec["status"] in ("queued", "initializing", "running", "paused"):
            self.stop_experiment(exp_id)
        with self._lock:
            self._jobs.pop(exp_id, None)
        return self._update_record(
            exp_id,
            {
                "status": "created",
                "startedAt": None,
                "completedAt": None,
                "trainingHistory": [],
                "evaluationRuns": [],
                "metrics": None,
                "baselineComparison": None,
                "error": None,
            },
        )

    def evaluate_experiment(self, exp_id: str, req: EvaluateExperimentRequest) -> dict[str, Any]:
        rec = self.get_experiment(exp_id)
        if rec["status"] in ("queued", "initializing", "running", "paused"):
            raise HTTPException(status_code=409, detail="Cannot run evaluation while experiment is active.")

        track = rec["track"]
        environment, target, _ = self._resolve_target(track, rec["environmentId"], rec["targetId"])
        cfg_eval = dict(rec["configuration"]["evaluation"])
        n_runs = int(req.runs or cfg_eval.get("runs", 3))
        eval_seed = int(req.seed if req.seed is not None else cfg_eval.get("seed", 1000))
        max_steps = int(req.maxSteps or cfg_eval.get("maxSteps", 240))
        compare_base = bool(
            req.compareBaseline if req.compareBaseline is not None else cfg_eval.get("compareBaseline", False)
        )
        alg = rec["algorithm"]
        reward_cfg = rec.get("rewardConfiguration") or {}
        placement = rec.get("placementMode") or "auto"

        model_obj = None
        device_obj = torch.device("cpu")
        evaluated_model_id: Optional[str] = None
        if alg == "ppo":
            evaluated_model_id = (
                req.modelId or (rec.get("checkpointRef") or {}).get("modelId") or rec.get("sourceModelId")
            )
            if not evaluated_model_id:
                raise HTTPException(status_code=409, detail="No trained checkpoint available to evaluate.")
            ckpt_path = self.resolve_model_path(evaluated_model_id, expected_track=track)
            device_obj, _ = resolve_device(str(rec["configuration"]["ppo"].get("device", "auto")))
            model_obj, _ = load_drone_checkpoint(ckpt_path, expected_track=track, device=device_obj)

        runs: list[dict[str, Any]] = []
        last_frame: Optional[dict[str, Any]] = None
        for r_idx in range(n_runs):
            res = run_single_drone_episode(
                track=track,
                environment=environment,
                target_record=target,
                algorithm=alg,
                seed=eval_seed + r_idx,
                max_steps=max_steps,
                placement_mode=placement,
                reward_config=reward_cfg,
                model=model_obj,
                device=device_obj,
                step_delay=0.0,
            )
            last_frame = res["finalState"]
            runs.append({k: v for k, v in res.items() if k != "finalState"})

        agg = aggregate_evaluation_runs(track, runs)
        baseline_comp = rec.get("baselineComparison")
        if alg == "ppo" and compare_base:
            base_runs: list[dict[str, Any]] = []
            for r_idx in range(n_runs):
                b_res = run_single_drone_episode(
                    track=track,
                    environment=environment,
                    target_record=target,
                    algorithm="baseline",
                    seed=eval_seed + r_idx,
                    max_steps=max_steps,
                    placement_mode=placement,
                    reward_config=reward_cfg,
                    step_delay=0.0,
                )
                base_runs.append({k: v for k, v in b_res.items() if k != "finalState"})
            baseline_comp = {"metrics": aggregate_evaluation_runs(track, base_runs), "runs": base_runs}

        if exp_id in self._jobs and last_frame is not None:
            with self._jobs[exp_id].lock:
                self._jobs[exp_id].live_frame = last_frame

        return self._update_record(
            exp_id,
            {
                "status": "completed",
                "completedAt": rec.get("completedAt") or _now_iso(),
                "evaluationRuns": runs,
                "metrics": agg,
                "baselineComparison": baseline_comp,
                "configuration": {
                    **rec["configuration"],
                    "evaluation": {
                        "runs": n_runs,
                        "seed": eval_seed,
                        "maxSteps": max_steps,
                        "modelId": evaluated_model_id,
                        "compareBaseline": compare_base,
                    },
                },
            },
        )

    def get_live_state(self, exp_id: str) -> dict[str, Any]:
        rec = self.get_experiment(exp_id)
        job = self._jobs.get(exp_id)
        if job is not None:
            with job.lock:
                return {
                    "experimentId": exp_id,
                    "track": rec["track"],
                    "status": rec["status"],
                    "phaseLabel": job.phase_label,
                    "currentEpisode": job.current_episode,
                    "totalEpisodes": job.total_episodes,
                    "currentReward": job.current_reward,
                    "bestReward": job.best_reward,
                    "progressPct": job.progress_pct,
                    "trainingHistory": list(job.training_history[-200:]),
                    "liveFrame": job.live_frame,
                    "metrics": rec.get("metrics"),
                    "checkpointRef": rec.get("checkpointRef"),
                    "error": rec.get("error"),
                }
        return {
            "experimentId": exp_id,
            "track": rec["track"],
            "status": rec["status"],
            "phaseLabel": rec["status"],
            "currentEpisode": len(rec.get("trainingHistory") or []),
            "totalEpisodes": int(rec["configuration"]["ppo"].get("episodes", 0)) if rec["algorithm"] == "ppo" else 1,
            "currentReward": (rec.get("metrics") or {}).get("episodeReward"),
            "bestReward": (rec.get("checkpointRef") or {}).get("bestReward"),
            "progressPct": 100.0 if rec["status"] == "completed" else 0.0,
            "trainingHistory": list(rec.get("trainingHistory") or [])[-200:],
            "liveFrame": None,
            "metrics": rec.get("metrics"),
            "checkpointRef": rec.get("checkpointRef"),
            "error": rec.get("error"),
        }


_DEFAULT_SERVICE: Optional[DroneExperimentService] = None


def get_drone_experiment_service() -> DroneExperimentService:
    global _DEFAULT_SERVICE
    if _DEFAULT_SERVICE is None:
        _DEFAULT_SERVICE = DroneExperimentService()
    return _DEFAULT_SERVICE
