"""Standardized 5-strategy benchmarking suite for Hospitality Lab."""

from __future__ import annotations

from typing import Any, Optional

import numpy as np

from app.hospitality.rl.env import (
    PREDEFINED_SCENARIOS,
    PROTOCOL_B_TEST_SCENARIOS,
    PROTOCOL_B_TRAIN_SCENARIOS,
    PROTOCOL_B_VAL_SCENARIOS,
)
from app.hospitality.rl.trainer import run_hospitality_episode

ALL_HOSPITALITY_STRATEGIES: tuple[str, ...] = (
    "full",
    "priority",
    "reservation",
    "deadlock",
    "rl",
)


def _stat_summary(values: list[float], decimals: int = 2) -> tuple[float, float]:
    if not values:
        return 0.0, 0.0
    arr = np.asarray(values, dtype=np.float64)
    return round(float(np.mean(arr)), decimals), round(float(np.std(arr, ddof=0)), decimals)


def run_hospitality_benchmark_suite(
    *,
    scenarios: Optional[list[str]] = None,
    seeds: Optional[list[int]] = None,
    strategies: Optional[list[str]] = None,
    max_steps: int = 120,
    dynamic_requests: bool = False,
    rl_model_id: Optional[str] = None,
    rl_service: Any = None,
) -> dict[str, Any]:
    """Benchmark Hospitality RL vs FULL, PRIORITY, RESERVATION, and DEADLOCK."""
    target_scenarios = list(scenarios) if scenarios is not None else list(PREDEFINED_SCENARIOS)
    target_seeds = list(seeds) if seeds is not None else [0, 101, 202]
    target_strategies = [s.lower() for s in (strategies or list(ALL_HOSPITALITY_STRATEGIES))]

    resolved_model_id = rl_model_id
    rl_model = None
    if "rl" in target_strategies:
        if rl_service is None:
            from app.hospitality.rl.service import get_hospitality_rl_service

            rl_service = get_hospitality_rl_service()
        resolved_model_id, rl_model = rl_service.get_loaded_model(rl_model_id)

    rows: list[dict[str, Any]] = []
    by_scenario: dict[str, dict[str, dict[str, Any]]] = {}

    for scenario_name in target_scenarios:
        by_scenario[scenario_name] = {}
        for strat in target_strategies:
            strat_ep_rows: list[dict[str, Any]] = []
            for ep_seed in target_seeds:
                row = run_hospitality_episode(
                    scenario_name=scenario_name,
                    strategy=strat,
                    max_steps=max_steps,
                    seed=int(ep_seed),
                    model=rl_model if strat == "rl" else None,
                    dynamic_requests=dynamic_requests,
                    deterministic=True,
                )
                rows.append(row)
                strat_ep_rows.append(row)

            by_scenario[scenario_name][strat] = {
                "scenario": scenario_name,
                "strategy": strat,
                "num_seeds": len(strat_ep_rows),
                "avg_completion_rate": _stat_summary([r["completion_rate"] for r in strat_ep_rows], 2)[0],
                "avg_makespan": _stat_summary([r["makespan"] for r in strat_ep_rows], 2)[0],
                "avg_service_time": _stat_summary([r["avg_service_time"] for r in strat_ep_rows], 2)[0],
                "avg_request_wait": _stat_summary([r["avg_request_wait"] for r in strat_ep_rows], 2)[0],
                "avg_resource_waits": _stat_summary([r["resource_waits"] for r in strat_ep_rows], 2)[0],
                "avg_path_length": _stat_summary([r["total_path_length"] for r in strat_ep_rows], 2)[0],
                "avg_deadlocks": _stat_summary([r["deadlocks_detected"] for r in strat_ep_rows], 2)[0],
                "avg_recoveries": _stat_summary([r["successful_recoveries"] for r in strat_ep_rows], 2)[0],
                "avg_utilization": _stat_summary([r["agent_utilization"] for r in strat_ep_rows], 2)[0],
                "avg_throughput": _stat_summary([r["throughput"] for r in strat_ep_rows], 4)[0],
                "avg_fairness": _stat_summary([r["fairness"] for r in strat_ep_rows], 3)[0],
                "episodes": strat_ep_rows,
            }

    summary_by_strategy: dict[str, dict[str, Any]] = {}
    for strat in target_strategies:
        s_rows = [r for r in rows if r["strategy"] == strat]
        if not s_rows:
            continue
        comp_m, comp_sd = _stat_summary([r["completion_rate"] for r in s_rows], 2)
        make_m, make_sd = _stat_summary([r["makespan"] for r in s_rows], 2)
        svc_m, _ = _stat_summary([r["avg_service_time"] for r in s_rows], 2)
        wait_m, _ = _stat_summary([r["avg_request_wait"] for r in s_rows], 2)
        rq_m, _ = _stat_summary([r["resource_waits"] for r in s_rows], 2)
        path_m, _ = _stat_summary([r["total_path_length"] for r in s_rows], 2)
        dl_m, _ = _stat_summary([r["deadlocks_detected"] for r in s_rows], 2)
        rec_att_m, _ = _stat_summary([r["recovery_attempts"] for r in s_rows], 2)
        rec_suc_m, _ = _stat_summary([r["successful_recoveries"] for r in s_rows], 2)
        thr_m, _ = _stat_summary([r["throughput"] for r in s_rows], 4)
        util_m, _ = _stat_summary([r["agent_utilization"] for r in s_rows], 2)
        fair_m, _ = _stat_summary([r["fairness"] for r in s_rows], 3)

        summary_by_strategy[strat] = {
            "strategy": strat,
            "num_runs": len(s_rows),
            "avg_completion_rate": comp_m,
            "std_completion_rate": comp_sd,
            "avg_makespan": make_m,
            "std_makespan": make_sd,
            "avg_service_time": svc_m,
            "avg_request_wait": wait_m,
            "avg_resource_waits": rq_m,
            "avg_total_path_length": path_m,
            "avg_deadlocks_detected": dl_m,
            "avg_recovery_attempts": rec_att_m,
            "avg_successful_recoveries": rec_suc_m,
            "avg_throughput": thr_m,
            "avg_agent_utilization": util_m,
            "avg_fairness": fair_m,
            "total_unresolved_requests": int(sum(r["unresolved_requests"] for r in s_rows)),
            "solved_all_count": sum(1 for r in s_rows if r["completion_rate"] == 100.0),
        }

    return {
        "domain": "hospitality",
        "scenarios": target_scenarios,
        "seeds": target_seeds,
        "strategies": target_strategies,
        "max_steps": max_steps,
        "dynamic_requests": dynamic_requests,
        "rl_model_id": resolved_model_id,
        "protocol_b_splits": {
            "train": list(PROTOCOL_B_TRAIN_SCENARIOS),
            "validation": list(PROTOCOL_B_VAL_SCENARIOS),
            "held_out_test": list(PROTOCOL_B_TEST_SCENARIOS),
        },
        "summary_by_strategy": summary_by_strategy,
        "by_scenario": by_scenario,
        "rows": rows,
    }
