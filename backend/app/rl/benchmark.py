"""Standardized benchmarking suite comparing FULL, PRIORITY, RESERVATION, DEADLOCK, RL (and A* baseline)."""

from __future__ import annotations

from typing import Any, Optional

import numpy as np

from app.algorithms.astar import a_star
from app.environments.scenario_loader import load_scenario
from app.metrics.metrics import SimulationMetrics
from app.models.action import Action, ActionType
from app.models.agent import AgentStatus
from app.rl.env import (
    PREDEFINED_SCENARIOS,
    build_state_from_environment,
    generate_procedural_state,
)
from app.rl.service import RLService, get_rl_service
from app.simulation.engine import SimulationEngine
from app.simulation.multi_agent_executor import CoordinationStrategy
from app.simulation.session import SimulationSession
from app.simulation.state import SimulationState


ALL_BENCHMARK_STRATEGIES: tuple[str, ...] = (
    "astar",
    "priority",
    "reservation",
    "deadlock",
    "full",
    "rl",
)


def _astar_actions(state: SimulationState) -> list[Action]:
    actions: list[Action] = []
    for agent in state.agents:
        if agent.status == AgentStatus.COMPLETED or agent.position == agent.goal:
            continue
        result = a_star(
            start=agent.position,
            goal=agent.goal,
            grid_width=state.grid_width,
            grid_height=state.grid_height,
            obstacles=state.obstacles,
        )
        action_type = ActionType.WAIT
        if result.success and len(result.path) > 1:
            nxt = result.path[1]
            dx = nxt.x - agent.position.x
            dy = nxt.y - agent.position.y
            action_type = (
                ActionType.MOVE_RIGHT if dx == 1 else
                ActionType.MOVE_LEFT if dx == -1 else
                ActionType.MOVE_DOWN if dy == 1 else
                ActionType.MOVE_UP if dy == -1 else
                ActionType.WAIT
            )
        actions.append(Action(agent_id=agent.id, action_type=action_type))
    return actions


def run_state_strategy(
    layout_name: str,
    initial_state: SimulationState,
    strategy: str,
    max_steps: int = 100,
    rl_model_id: Optional[str] = None,
    rl_service: Optional[RLService] = None,
) -> dict[str, Any]:
    """Execute one strategy on an explicit ``SimulationState`` and compute standardized metrics."""
    strat = strategy.lower()

    if strat == "astar":
        metrics = SimulationMetrics()
        metrics.total_agents = len(initial_state.agents)
        engine = SimulationEngine(initial_state.model_copy(deep=True), metrics)
        engine._grid_width = initial_state.grid_width
        engine._grid_height = initial_state.grid_height

        for _ in range(max_steps):
            agents_by_id = {a.id: a for a in engine.state.agents}
            for agent in engine.state.agents:
                if agent.position == agent.goal:
                    agent.status = AgentStatus.COMPLETED
            for goal in engine.state.goals:
                assigned = agents_by_id.get(goal.assigned_agent_id)
                goal.is_completed = bool(
                    assigned and assigned.position == assigned.goal and goal.position == assigned.goal
                )
            metrics.completed_agents = sum(
                1 for a in engine.state.agents if a.status == AgentStatus.COMPLETED
            )
            if metrics.completed_agents == len(engine.state.agents):
                metrics.mark_complete("all_agents_completed")
                engine.state.is_finished = True
                break

            before = {a.id: a.position for a in engine.state.agents}
            engine.step(
                actions=_astar_actions(engine.state),
                grid_width=engine.state.grid_width,
                grid_height=engine.state.grid_height,
                policy_mode=True,
            )
            moved = sum(
                abs(a.position.x - before[a.id].x) + abs(a.position.y - before[a.id].y)
                for a in engine.state.agents
            )
            metrics.add_path_length(float(moved))

            for agent in engine.state.agents:
                if agent.position == agent.goal:
                    agent.status = AgentStatus.COMPLETED
            metrics.completed_agents = sum(
                1 for a in engine.state.agents if a.status == AgentStatus.COMPLETED
            )
            if metrics.completed_agents == len(engine.state.agents):
                metrics.mark_complete("all_agents_completed")
                engine.state.is_finished = True
                break
        else:
            metrics.mark_complete("max_steps_reached")

        state = engine.state
        return _format_benchmark_row(
            layout_name=layout_name,
            strategy="astar",
            total_agents=len(state.agents),
            completed_agents=metrics.completed_agents,
            makespan=state.current_step,
            total_path_cost=metrics.total_path_length,
            collision_count=metrics.collisions_prevented,
            deadlocks_detected=metrics.deadlocks_detected,
            deadlock_events=metrics.deadlock_incidents,
            deadlock_steps=metrics.deadlock_steps,
            recovery_attempts=metrics.deadlock_recovery_attempts,
            successful_recoveries=metrics.successful_recoveries,
            waiting_steps=metrics.waiting_steps,
            termination_reason=metrics.simulation_termination_reason or "max_steps_reached",
        )

    service = rl_service or get_rl_service()
    session = SimulationSession()
    if strat == "rl":
        resolved_id, runner = service.create_policy_runner(
            model_id=rl_model_id, deterministic=True, max_steps=max_steps
        )
        session.load_state(
            layout_name,
            initial_state,
            strategy=CoordinationStrategy.FULL,
            max_steps=max_steps,
        )
        session._rl_runner = runner  # type: ignore[attr-defined]
        session.rl_model_id = resolved_id
        session.policy_mode = "rl"
        runner.reset(session.state, max_steps=max_steps)
    else:
        strategy_enum = CoordinationStrategy(strat)
        session.load_state(
            layout_name,
            initial_state,
            strategy=strategy_enum,
            max_steps=max_steps,
        )

    session.run()
    state = session.state
    metrics = session.metrics
    return _format_benchmark_row(
        layout_name=layout_name,
        strategy=strat,
        total_agents=len(state.agents),
        completed_agents=metrics.completed_agents,
        makespan=state.current_step,
        total_path_cost=metrics.total_path_length,
        collision_count=metrics.collisions_prevented,
        deadlocks_detected=metrics.deadlocks_detected,
        deadlock_events=metrics.deadlock_incidents,
        deadlock_steps=metrics.deadlock_steps,
        recovery_attempts=metrics.deadlock_recovery_attempts,
        successful_recoveries=metrics.successful_recoveries,
        waiting_steps=metrics.waiting_steps,
        termination_reason=metrics.simulation_termination_reason or "finished",
    )


def _format_benchmark_row(
    *,
    layout_name: str,
    strategy: str,
    total_agents: int,
    completed_agents: int,
    makespan: int,
    total_path_cost: float,
    collision_count: int,
    deadlocks_detected: int,
    deadlock_events: int,
    deadlock_steps: int,
    recovery_attempts: int,
    successful_recoveries: int,
    waiting_steps: int,
    termination_reason: str,
) -> dict[str, Any]:
    task_completion_rate = round((completed_agents / total_agents * 100.0) if total_agents else 0.0, 2)
    deadlock_frequency = round(deadlock_events / float(max(makespan, 1)), 4)
    average_waiting_time = round(waiting_steps / float(max(total_agents, 1)), 2)
    throughput = round(completed_agents / float(max(makespan, 1)), 4)
    rounded_path = round(float(total_path_cost), 2)
    return {
        "layout": layout_name,
        "strategy": strategy,
        "total_agents": total_agents,
        "completed_agents": completed_agents,
        "task_completion_rate": task_completion_rate,
        "makespan": makespan,
        "total_path_length": rounded_path,
        "total_path_cost": rounded_path,
        "collision_count": collision_count,
        "deadlocks_detected": deadlocks_detected,
        "deadlock_events": deadlock_events,
        "deadlock_incidents": deadlock_events,
        "deadlock_steps": deadlock_steps,
        "recovery_attempts": recovery_attempts,
        "successful_recoveries": successful_recoveries,
        "deadlock_frequency": deadlock_frequency,
        "waiting_steps": waiting_steps,
        "average_waiting_time": average_waiting_time,
        "throughput": throughput,
        "termination_reason": termination_reason,
    }


def _stat_summary(values: list[float], decimals: int = 2) -> tuple[float, float, float, float]:
    arr = np.asarray(values, dtype=np.float64)
    return (
        round(float(np.mean(arr)), decimals),
        round(float(np.std(arr, ddof=0)), decimals),
        round(float(np.min(arr)), decimals),
        round(float(np.max(arr)), decimals),
    )


def run_benchmark_suite(
    layouts: Optional[list[str]] = None,
    unseen_seeds: Optional[list[int]] = None,
    strategies: Optional[list[str]] = None,
    max_steps: int = 100,
    rl_model_id: Optional[str] = None,
    rl_service: Optional[RLService] = None,
) -> dict[str, Any]:
    """Benchmark RL vs classical algorithms across identical layouts and multiple seeds."""
    target_layouts = layouts if layouts is not None else list(PREDEFINED_SCENARIOS)
    target_seeds = unseen_seeds if unseen_seeds is not None else [101, 202, 303]
    target_strategies = [s.lower() for s in (strategies or list(ALL_BENCHMARK_STRATEGIES))]

    test_cases: list[tuple[str, SimulationState]] = []
    for name in target_layouts:
        env = load_scenario(name)
        test_cases.append((name, build_state_from_environment(env)))

    for seed in target_seeds:
        rng = np.random.default_rng(seed)
        proc_state = generate_procedural_state(rng)
        test_cases.append((f"unseen_seed_{seed}", proc_state))

    rows: list[dict[str, Any]] = []
    by_layout: dict[str, dict[str, dict[str, Any]]] = {}

    for layout_name, state in test_cases:
        by_layout[layout_name] = {}
        for strat in target_strategies:
            row = run_state_strategy(
                layout_name=layout_name,
                initial_state=state.model_copy(deep=True),
                strategy=strat,
                max_steps=max_steps,
                rl_model_id=rl_model_id,
                rl_service=rl_service,
            )
            rows.append(row)
            by_layout[layout_name][strat] = row

    summary_by_strategy: dict[str, dict[str, Any]] = {}
    for strat in target_strategies:
        strat_rows = [r for r in rows if r["strategy"] == strat]
        if not strat_rows:
            continue
        comp_mean, comp_std, comp_min, comp_max = _stat_summary([r["task_completion_rate"] for r in strat_rows], 2)
        make_mean, make_std, make_min, make_max = _stat_summary([r["makespan"] for r in strat_rows], 2)
        path_mean, path_std, _, _ = _stat_summary([r["total_path_length"] for r in strat_rows], 2)
        col_mean, col_std, _, _ = _stat_summary([r["collision_count"] for r in strat_rows], 2)
        dl_mean, dl_std, _, _ = _stat_summary([r["deadlocks_detected"] for r in strat_rows], 2)
        dle_mean, dle_std, _, _ = _stat_summary([r["deadlock_events"] for r in strat_rows], 2)
        rec_att_mean, _, _, _ = _stat_summary([r["recovery_attempts"] for r in strat_rows], 2)
        rec_suc_mean, rec_suc_std, _, _ = _stat_summary([r["successful_recoveries"] for r in strat_rows], 2)
        df_mean, df_std, _, _ = _stat_summary([r["deadlock_frequency"] for r in strat_rows], 4)
        wait_mean, wait_std, _, _ = _stat_summary([r["average_waiting_time"] for r in strat_rows], 2)
        thr_mean, thr_std, _, _ = _stat_summary([r["throughput"] for r in strat_rows], 4)

        summary_by_strategy[strat] = {
            "strategy": strat,
            "num_runs": len(strat_rows),
            "avg_task_completion_rate": comp_mean,
            "std_task_completion_rate": comp_std,
            "min_task_completion_rate": comp_min,
            "max_task_completion_rate": comp_max,
            "avg_makespan": make_mean,
            "std_makespan": make_std,
            "min_makespan": make_min,
            "max_makespan": make_max,
            "avg_total_path_length": path_mean,
            "std_total_path_length": path_std,
            "avg_total_path_cost": path_mean,
            "std_total_path_cost": path_std,
            "avg_collision_count": col_mean,
            "std_collision_count": col_std,
            "avg_deadlocks_detected": dl_mean,
            "std_deadlocks_detected": dl_std,
            "avg_deadlock_events": dle_mean,
            "std_deadlock_events": dle_std,
            "avg_recovery_attempts": rec_att_mean,
            "avg_successful_recoveries": rec_suc_mean,
            "std_successful_recoveries": rec_suc_std,
            "avg_deadlock_frequency": df_mean,
            "std_deadlock_frequency": df_std,
            "avg_waiting_time": wait_mean,
            "std_waiting_time": wait_std,
            "avg_throughput": thr_mean,
            "std_throughput": thr_std,
            "solved_all_count": sum(1 for r in strat_rows if r["task_completion_rate"] == 100.0),
        }

    return {
        "layouts": [name for name, _ in test_cases],
        "predefined_layouts": list(target_layouts),
        "unseen_seeds": list(target_seeds),
        "max_steps": max_steps,
        "strategies": target_strategies,
        "rl_model_id": rl_model_id,
        "summary_by_strategy": summary_by_strategy,
        "by_layout": by_layout,
        "rows": rows,
    }
