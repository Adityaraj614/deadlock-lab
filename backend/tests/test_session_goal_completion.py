from app.models.agent import Agent, AgentStatus
from app.models.goal import Goal
from app.models.position import Position
from app.simulation.state import SimulationState
from app.simulation.session import SimulationSession


def goal_state() -> SimulationState:
    return SimulationState(
        grid_width=5,
        grid_height=5,
        agents=[
            Agent(id="robot_1", position=Position(x=0, y=0), goal=Position(x=1, y=0)),
            Agent(id="robot_2", position=Position(x=0, y=2), goal=Position(x=4, y=4)),
        ],
        goals=[
            Goal(id="goal_1", position=Position(x=1, y=0), assigned_agent_id="robot_1"),
            Goal(id="goal_2", position=Position(x=4, y=4), assigned_agent_id="robot_2"),
        ],
    )


def test_completion_marks_only_the_assigned_goal_and_repeated_handling_is_idempotent():
    session = SimulationSession()
    session.load_state("goal_test", goal_state())

    session.step()
    assert session.state.agents[0].status is AgentStatus.COMPLETED
    assert session.state.goals[0].is_completed is True
    assert session.state.goals[1].is_completed is False
    assert session.metrics.completed_agents == 1

    session._mark_completed()
    assert session.state.goals[0].is_completed is True
    assert session.state.goals[1].is_completed is False
    assert session.metrics.completed_agents == 1


def test_reset_restores_agents_and_all_goals_to_incomplete_initial_state():
    session = SimulationSession()
    session.load_state("goal_test", goal_state())
    session.run(steps=3)
    assert any(goal.is_completed for goal in session.state.goals)

    reset = session.reset()
    assert all(goal.is_completed is False for goal in reset.goals)
    assert all(agent.status is AgentStatus.IDLE for agent in reset.agents)
    assert session.metrics.completed_agents == 0
