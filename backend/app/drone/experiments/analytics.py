"""Analytics and cross-run comparison service for Drone Lab experiments."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException

from app.drone.experiments.storage import DroneExperimentStore

SHOW_METRICS_META = [
    {"key": "formationAccuracy", "label": "Formation accuracy (%)", "direction": "max"},
    {"key": "formationCompletion", "label": "Formation completion (%)", "direction": "max"},
    {"key": "formationPositionError", "label": "Position error (m)", "direction": "min"},
    {"key": "transitionCompletion", "label": "Transition completion (%)", "direction": "max"},
    {"key": "averageTransitionTime", "label": "Avg transition time (s)", "direction": "min"},
    {"key": "trajectorySmoothness", "label": "Trajectory smoothness (%)", "direction": "max"},
    {"key": "collisionEvents", "label": "Collision events", "direction": "min"},
    {"key": "unsafeSeparationEvents", "label": "Unsafe separation events", "direction": "min"},
    {"key": "minSeparation", "label": "Minimum separation (m)", "direction": "max"},
    {"key": "obstacleViolations", "label": "Obstacle violations", "direction": "min"},
    {"key": "episodeReward", "label": "Episode reward", "direction": "max"},
]

MISSION_METRICS_META = [
    {"key": "missionSuccessRate", "label": "Mission success rate (%)", "direction": "max"},
    {"key": "taskCompletion", "label": "Task completion (%)", "direction": "max"},
    {"key": "waypointCompletion", "label": "Waypoint completion (%)", "direction": "max"},
    {"key": "executionTime", "label": "Execution time (s)", "direction": "min"},
    {"key": "totalDistance", "label": "Total distance (m)", "direction": "min"},
    {"key": "pathEfficiency", "label": "Path efficiency (%)", "direction": "max"},
    {"key": "searchCoverage", "label": "Search coverage (%)", "direction": "max"},
    {"key": "targetsDetected", "label": "Targets detected", "direction": "max"},
    {"key": "collisionCount", "label": "Collision count", "direction": "min"},
    {"key": "unsafeSeparationEvents", "label": "Unsafe separation events", "direction": "min"},
    {"key": "minSeparation", "label": "Minimum separation (m)", "direction": "max"},
    {"key": "obstacleViolations", "label": "Obstacle violations", "direction": "min"},
    {"key": "trajectorySmoothness", "label": "Trajectory smoothness (%)", "direction": "max"},
    {"key": "episodeReward", "label": "Episode reward", "direction": "max"},
]


def _check_compatibility(experiments: list[dict[str, Any]]) -> dict[str, Any]:
    if not experiments:
        return {"compatible": False, "level": "insufficient", "warnings": ["No experiments selected."], "differences": []}

    ref = experiments[0]
    differences: list[dict[str, Any]] = []
    warnings: list[str] = []
    incompatible_reasons: list[str] = []

    fields_to_check = [
        ("environmentId", "Environment", True),
        ("targetId", "Show / Mission", True),
        ("fleetSize", "Fleet size", True),
        ("placementMode", "Initial placement", False),
        ("seed", "Training / run seed", False),
        ("algorithm", "Algorithm", False),
    ]

    for field, label, hard_incompat in fields_to_check:
        vals = [e.get(field) for e in experiments]
        unique = {str(v) for v in vals}
        if len(unique) > 1:
            differences.append({
                "field": field,
                "label": label,
                "values": [{"experimentId": e["experimentId"], "name": e["name"], "value": e.get(field)} for e in experiments],
                "hardMismatch": hard_incompat,
            })
            if hard_incompat:
                incompatible_reasons.append(f"{label} differs across selected runs")
            else:
                warnings.append(f"{label} differs across selected runs")

    # Evaluation seeds & steps differences
    eval_seeds = {str((e.get("configuration") or {}).get("evaluation", {}).get("seed")) for e in experiments}
    if len(eval_seeds) > 1:
        differences.append({
            "field": "evaluation.seed",
            "label": "Evaluation seed",
            "values": [
                {"experimentId": e["experimentId"], "name": e["name"], "value": (e.get("configuration") or {}).get("evaluation", {}).get("seed")}
                for e in experiments
            ],
            "hardMismatch": False,
        })
        warnings.append("Evaluation seeds differ across selected runs")

    # PPO hyperparameter & reward differences + evaluation config differences
    for ev_key, ev_label in (("runs", "Evaluation runs"), ("maxSteps", "Evaluation max steps")):
        ev_vals = {str((e.get("configuration") or {}).get("evaluation", {}).get(ev_key)) for e in experiments}
        if len(ev_vals) > 1:
            differences.append({
                "field": f"evaluation.{ev_key}",
                "label": ev_label,
                "values": [
                    {"experimentId": e["experimentId"], "name": e["name"], "value": (e.get("configuration") or {}).get("evaluation", {}).get(ev_key)}
                    for e in experiments
                ],
                "hardMismatch": False,
            })

    ppo_runs = [e for e in experiments if e.get("algorithm") == "ppo"]
    if len(ppo_runs) > 1:
        for hp_key in (
            "episodes",
            "maxSteps",
            "learningRate",
            "gamma",
            "gaeLambda",
            "ppoEpochs",
            "minibatchSize",
            "clipEps",
            "entropyCoef",
            "valueCoef",
            "hiddenDim",
        ):
            hp_vals = {str((e.get("configuration") or {}).get("ppo", {}).get(hp_key)) for e in ppo_runs}
            if len(hp_vals) > 1:
                differences.append({
                    "field": f"ppo.{hp_key}",
                    "label": f"PPO {hp_key}",
                    "values": [
                        {"experimentId": e["experimentId"], "name": e["name"], "value": (e.get("configuration") or {}).get("ppo", {}).get(hp_key)}
                        for e in ppo_runs
                    ],
                    "hardMismatch": False,
                })
        reward_keys = sorted({k for e in ppo_runs for k in (e.get("rewardConfiguration") or {}).keys()})
        for rk in reward_keys:
            r_vals = {str((e.get("rewardConfiguration") or {}).get(rk)) for e in ppo_runs}
            if len(r_vals) > 1:
                differences.append({
                    "field": f"reward.{rk}",
                    "label": f"Reward weight: {rk}",
                    "values": [
                        {"experimentId": e["experimentId"], "name": e["name"], "value": (e.get("rewardConfiguration") or {}).get(rk)}
                        for e in ppo_runs
                    ],
                    "hardMismatch": False,
                })

    incomplete = [e["name"] for e in experiments if e.get("status") != "completed" or not e.get("metrics")]
    if incomplete:
        incompatible_reasons.append(f"Incomplete experiments without full metrics: {', '.join(incomplete)}")

    level = "compatible"
    if incompatible_reasons:
        level = "incompatible"
    elif warnings:
        level = "partial"

    return {
        "compatible": not incompatible_reasons,
        "level": level,
        "warnings": incompatible_reasons + warnings,
        "differences": differences,
    }


def _generate_summary(
    track: str,
    experiments: list[dict[str, Any]],
    compatibility: dict[str, Any],
    metrics_meta: list[dict[str, Any]],
) -> dict[str, Any]:
    completed = [e for e in experiments if e.get("status") == "completed" and e.get("metrics")]
    if len(completed) < 2:
        return {
            "comparableRuns": len(completed),
            "statements": [
                "At least two completed experiments are required to evaluate comparative performance."
            ],
            "improvements": [],
            "regressions": [],
            "safetyNotes": [],
            "rewardVsPerformanceNote": None,
        }

    ref = completed[0]
    ref_m = ref["metrics"]
    statements: list[str] = []
    improvements: list[str] = []
    regressions: list[str] = []
    safety_notes: list[str] = []

    if not compatibility["compatible"]:
        statements.append(
            "Warning: Selected experiments differ in core scenario constraints ("
            + "; ".join(compatibility["warnings"][:3])
            + "). Treat metric differences with caution."
        )

    # Identify best run per domain metric (excluding episodeReward)
    domain_keys = [m for m in metrics_meta if m["key"] != "episodeReward"]
    safety_keys = {"collisionEvents", "collisionCount", "unsafeSeparationEvents", "minSeparation", "obstacleViolations"}

    for cand in completed[1:]:
        cand_m = cand["metrics"]
        for m in domain_keys:
            key = m["key"]
            v_ref = ref_m.get(key)
            v_cand = cand_m.get(key)
            if v_ref is None or v_cand is None:
                continue
            delta = float(v_cand) - float(v_ref)
            if abs(delta) < 1e-6:
                continue
            better = (delta > 0) if m["direction"] == "max" else (delta < 0)
            msg = f"{cand['name']} vs {ref['name']}: {m['label']} changed by {delta:+.2f} ({v_ref} -> {v_cand})"
            if key in safety_keys:
                safety_notes.append(("Improved: " if better else "Degraded: ") + msg)
            elif better:
                improvements.append(msg)
            else:
                regressions.append(msg)

    # Explicitly distinguish reward optimization vs real-world metrics
    reward_notes: list[str] = []
    aligned_notes: list[str] = []
    ref_rew = ref_m.get("episodeReward")
    primary_key = "formationAccuracy" if track == "show" else "missionSuccessRate"
    primary_label = "Formation accuracy" if track == "show" else "Mission success rate"
    for cand in completed[1:]:
        cand_rew = cand["metrics"].get("episodeReward")
        if ref_rew is not None and cand_rew is not None and float(cand_rew) != float(ref_rew):
            rew_up = float(cand_rew) > float(ref_rew)
            p_ref = ref_m.get(primary_key)
            p_cand = cand["metrics"].get(primary_key)
            if p_ref is not None and p_cand is not None:
                p_up = float(p_cand) > float(p_ref)
                p_down = float(p_cand) < float(p_ref)
                if rew_up and not p_up:
                    reward_notes.append(
                        f"Note: {cand['name']} achieved higher episode reward ({cand_rew} vs {ref_rew}) "
                        f"than {ref['name']}, but did NOT improve {primary_label} ({p_cand} vs {p_ref}). "
                        "Higher reward does not guarantee superior operational performance."
                    )
                elif not rew_up and p_up:
                    reward_notes.append(
                        f"Note: {cand['name']} had lower episode reward ({cand_rew} vs {ref_rew}) "
                        f"than {ref['name']}, yet achieved higher {primary_label} ({p_cand} vs {p_ref})."
                    )
                elif rew_up and p_up and not p_down:
                    aligned_notes.append(
                        f"{cand['name']} increased both episode reward ({cand_rew} vs {ref_rew}) "
                        f"and {primary_label} ({p_cand} vs {p_ref}) relative to {ref['name']}."
                    )
    reward_note: str | None = (
        " ".join(reward_notes[:2])
        if reward_notes
        else (aligned_notes[0] if aligned_notes else None)
    )

    if not improvements and not regressions:
        statements.append("Selected completed runs produced identical measured domain metrics.")
    else:
        if improvements:
            statements.append(f"Observed {len(improvements)} metric improvement(s) relative to '{ref['name']}'.")
        if regressions:
            statements.append(f"Observed {len(regressions)} metric decline(s) relative to '{ref['name']}'.")
        if not safety_notes:
            statements.append("Safety metrics (collisions, unsafe separations, obstacle violations) were unchanged across compared runs.")

    return {
        "comparableRuns": len(completed),
        "referenceExperimentId": ref["experimentId"],
        "referenceName": ref["name"],
        "statements": statements,
        "improvements": improvements[:8],
        "regressions": regressions[:8],
        "safetyNotes": safety_notes[:8],
        "rewardVsPerformanceNote": reward_note,
    }


def compare_experiments(
    track: str,
    experiment_ids: list[str],
    store: DroneExperimentStore,
) -> dict[str, Any]:
    experiments: list[dict[str, Any]] = []
    seen: set[str] = set()
    for eid in experiment_ids:
        if eid in seen:
            continue
        seen.add(eid)
        rec = store.get(eid)
        if rec is None:
            raise HTTPException(status_code=404, detail=f"Experiment '{eid}' not found.")
        if rec.get("track") != track:
            raise HTTPException(
                status_code=400,
                detail=f"Experiment '{rec.get('name', eid)}' belongs to track '{rec.get('track')}', not '{track}'.",
            )
        experiments.append(rec)

    metrics_meta = SHOW_METRICS_META if track == "show" else MISSION_METRICS_META
    compatibility = _check_compatibility(experiments)

    comparison_rows: list[dict[str, Any]] = []
    ref_metrics = (experiments[0].get("metrics") or {}) if experiments else {}
    for m in metrics_meta:
        key = m["key"]
        values = []
        for idx, exp in enumerate(experiments):
            val = (exp.get("metrics") or {}).get(key)
            ref_val = ref_metrics.get(key)
            delta = (
                round(float(val) - float(ref_val), 3)
                if idx > 0 and val is not None and ref_val is not None
                else None
            )
            values.append({
                "experimentId": exp["experimentId"],
                "name": exp["name"],
                "algorithm": exp["algorithm"],
                "value": val,
                "deltaFromRef": delta,
            })
        comparison_rows.append({**m, "values": values})

    training_curves = [
        {
            "experimentId": exp["experimentId"],
            "name": exp["name"],
            "algorithm": exp["algorithm"],
            "history": [
                {
                    "episode": h.get("episode"),
                    "episode_reward": h.get("episode_reward"),
                    "policy_loss": h.get("policy_loss"),
                    "value_loss": h.get("value_loss"),
                    "entropy": h.get("entropy"),
                    "primaryMetric": (
                        (h.get("metrics") or {}).get("formationAccuracy")
                        if track == "show"
                        else (h.get("metrics") or {}).get("missionSuccessRate")
                    ),
                }
                for h in (exp.get("trainingHistory") or [])
            ],
        }
        for exp in experiments
    ]

    summary = _generate_summary(track, experiments, compatibility, metrics_meta)

    return {
        "track": track,
        "experiments": [
            {
                "experimentId": e["experimentId"],
                "name": e["name"],
                "algorithm": e["algorithm"],
                "mode": e["mode"],
                "ppoMode": e.get("ppoMode"),
                "status": e["status"],
                "environmentId": e["environmentId"],
                "environmentName": e.get("environmentName"),
                "targetId": e["targetId"],
                "targetName": e.get("targetName"),
                "fleetSize": e.get("fleetSize"),
                "seed": e.get("seed"),
                "configuration": e.get("configuration"),
                "rewardConfiguration": e.get("rewardConfiguration"),
                "checkpointRef": e.get("checkpointRef"),
                "metrics": e.get("metrics"),
                "evaluationRuns": e.get("evaluationRuns") or [],
                "baselineComparison": e.get("baselineComparison"),
                "createdAt": e.get("createdAt"),
                "completedAt": e.get("completedAt"),
            }
            for e in experiments
        ],
        "compatibility": compatibility,
        "metricComparison": comparison_rows,
        "trainingCurves": training_curves,
        "summary": summary,
    }
