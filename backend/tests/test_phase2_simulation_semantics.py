from app.metrics.metrics import SimulationMetrics
from app.experiment import run_experiment
from app.models.action import Action, ActionType
from app.models.agent import Agent, AgentStatus
from app.models.goal import Goal
from app.models.position import Position
from app.simulation.session import SimulationSession
from app.simulation.state import SimulationState


def make_state(*, complete=False, agents=True):
    if not agents:
        return SimulationState(grid_width=4, grid_height=4)
    first_position = Position(x=3, y=0) if complete else Position(x=0, y=0)
    return SimulationState(
        grid_width=4,
        grid_height=4,
        agents=[Agent(id="robot_1", position=first_position, goal=Position(x=3, y=0))],
        goals=[Goal(id="goal_1", position=Position(x=3, y=0), assigned_agent_id="robot_1")],
    )


def test_all_agents_complete_has_completed_status_and_consistent_metrics():
    session = SimulationSession()
    session.load_state("complete", make_state(complete=True), max_steps=5)

    result = session.step()
    metrics = session.metrics.to_dict()

    assert session.status == "completed"
    assert result.is_finished is True
    assert metrics["total_agents"] == 1
    assert metrics["completed_agents"] == 1
    assert metrics["completion_rate"] == 100.0
    assert metrics["simulation_termination_reason"] == "all_agents_completed"


def test_max_steps_reached_is_not_completed_when_agents_remain():
    session = SimulationSession()
    session.load_state("limited", make_state(), max_steps=1)

    session.run()

    assert session.status == "max_steps_reached"
    assert session.metrics.completed_agents == 0
    assert session.metrics.completion_rate == 0.0
    assert session.metrics.simulation_termination_reason == "max_steps_reached"


def test_pause_resume_preserves_step_count_and_restarts_execution():
    session = SimulationSession()
    session.load_state("pause", make_state(), max_steps=5)
    session.step()
    before_pause = session.state.current_step

    paused = session.pause()
    assert session.status == "paused"
    assert paused.current_step == before_pause
    session.run(steps=2)
    assert session.state.current_step == before_pause

    resumed = session.resume()
    assert session.status == "running"
    assert resumed.current_step == before_pause
    session.step()
    assert session.state.current_step == before_pause + 1


def test_reset_clears_metrics_and_restores_goal_completion():
    session = SimulationSession()
    session.load_state("reset", make_state(), max_steps=5)
    session.step()
    assert session.metrics.total_steps == 1

    reset = session.reset()
    metrics = session.metrics.to_dict()
    assert reset.current_step == 0
    assert reset.agents[0].status is AgentStatus.IDLE
    assert reset.goals[0].is_completed is False
    assert metrics["total_steps"] == 0
    assert metrics["completed_agents"] == 0
    assert metrics["completion_rate"] == 0.0
    assert metrics["execution_time"] == 0.0


def test_zero_agent_completion_rate_is_safe():
    metrics = SimulationMetrics()
    metrics.total_agents = 0
    metrics.completed_agents = 0
    data = metrics.to_dict()
    assert data["completion_rate"] == 0.0


def test_execution_time_uses_monotonic_active_time_and_excludes_pause(monkeypatch):
    now = [100.0]
    monkeypatch.setattr("app.simulation.session.time.perf_counter", lambda: now[0])

    session = SimulationSession()
    session.load_state("timed", make_state(), max_steps=5)
    now[0] = 110.0
    session.step()
    now[0] = 115.0
    session.serialize_state()
    assert session.metrics.execution_time == 5.0

    session.pause()
    now[0] = 215.0
    session.serialize_state()
    assert session.metrics.execution_time == 5.0

    session.resume()
    now[0] = 220.0
    session.serialize_state()
    assert session.metrics.execution_time == 10.0


def test_blocked_events_are_counted_once_per_agent_per_step():
    state = SimulationState(
        grid_width=4,
        grid_height=2,
        agents=[
            Agent(id="robot_1", position=Position(x=0, y=0), goal=Position(x=3, y=0)),
            Agent(id="robot_2", position=Position(x=2, y=0), goal=Position(x=3, y=1)),
        ],
    )
    session = SimulationSession()
    session.load_state("blocked", state, max_steps=3)
    session.step([
        Action(agent_id="robot_1", action_type=ActionType.MOVE_RIGHT),
        Action(agent_id="robot_2", action_type=ActionType.MOVE_LEFT),
    ])

    assert session.metrics.blocked_events == 2
    assert session.metrics.collisions_prevented == 2


def test_recovery_attempts_and_successes_are_distinct_metrics():
    metrics = SimulationMetrics()
    metrics.record_deadlock_recovery_attempt()
    metrics.record_deadlock_recovery_attempt()
    metrics.record_successful_recovery()

    data = metrics.to_dict()
    assert data["recovery_attempts"] == 2
    assert data["deadlock_recovery_attempts"] == 2
    assert data["successful_recoveries"] == 1


def test_experiment_uses_the_same_metric_definitions_as_live_session():
    live = SimulationSession()
    live.load("simple_warehouse", max_steps=100)
    live.run()
    experiment = run_experiment("simple_warehouse", max_steps=100, run_id="phase2-consistency")

    assert experiment["current_step"] == live.metrics.total_steps
    assert experiment["total_agents"] == live.metrics.total_agents
    assert experiment["completed_agents"] == live.metrics.completed_agents
    assert experiment["completion_rate"] == live.metrics.completion_rate
    assert experiment["waiting_steps"] == live.metrics.waiting_steps
    assert experiment["blocked_events"] == live.metrics.blocked_events
    assert experiment["deadlocks_detected"] == live.metrics.deadlocks_detected
    assert experiment["recovery_attempts"] == live.metrics.deadlock_recovery_attempts
    assert experiment["successful_recoveries"] == live.metrics.successful_recoveries
    assert experiment["collisions_prevented"] == live.metrics.collisions_prevented
    assert experiment["total_path_length"] == round(live.metrics.total_path_length, 2)
