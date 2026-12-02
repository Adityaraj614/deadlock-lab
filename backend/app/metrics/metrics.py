from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field, fields

from app.models.agent import Agent, AgentStatus
from app.simulation.state import SimulationState


@dataclass
class SimulationMetrics:
    """Metrics collected during a multi-agent simulation run.

    Provides programmatic access to simulation performance and
    coordination statistics, suitable for frontend charting.
    """

    total_agents: int = 0
    total_steps: int = 0
    completed_agents: int = 0
    waiting_agents: int = 0
    blocked_agents: int = 0
    waiting_steps: int = 0
    blocked_events: int = 0
    collisions_prevented: int = 0
    deadlocks_detected: int = 0
    deadlock_recovery_attempts: int = 0
    successful_recoveries: int = 0
    deadlock_incidents: int = 0
    deadlock_steps: int = 0
    total_path_length: float = 0.0
    average_steps_per_completed: float = 0.0
    simulation_complete: bool = False
    simulation_termination_reason: str | None = None
    execution_time: float = 0.0
    _active_deadlock: frozenset[str] = field(default_factory=frozenset, repr=False)

    # ------------------------------------------------------------------
    # Step-by-step collection
    # ------------------------------------------------------------------

    def record_step(self, state: SimulationState) -> None:
        """Record metrics from a single simulation step."""

        self.total_steps += 1
        self.total_agents = len(state.agents)

        # Count agent statuses.
        self.waiting_agents = sum(
            1 for a in state.agents if a.status == AgentStatus.WAITING
        )
        self.blocked_agents = sum(
            1 for a in state.agents if a.status == AgentStatus.BLOCKED
        )
        # ``waiting_steps`` is the aggregate number of agents waiting during
        # this timestep.  ``blocked_events`` is recorded separately by the
        # executor for movement attempts rejected by coordination, so that a
        # blocked attempt is counted exactly once.
        self.waiting_steps += self.waiting_agents

        # Completed agents have reached their goal.
        self.completed_agents = sum(
            1 for a in state.agents if a.status == AgentStatus.COMPLETED
        )

    # ------------------------------------------------------------------
    # Collision tracking
    # ------------------------------------------------------------------

    def record_collision_prevented(self) -> None:
        """Record that a collision was prevented during movement coordination."""
        self.collisions_prevented += 1

    def record_blocked_events(self, count: int) -> None:
        """Record movement attempts rejected during one timestep."""
        self.blocked_events += max(count, 0)

    # ------------------------------------------------------------------
    # Deadlock tracking
    # ------------------------------------------------------------------

    def record_deadlock_detected(self) -> None:
        """Record that a deadlock was detected."""
        self.deadlocks_detected += 1

    def record_deadlock_incident(self, agents: set[str]) -> bool:
        """Record a new deadlock incident, ignoring persistent repeats."""
        fingerprint = frozenset(agents)
        if not fingerprint or fingerprint == self._active_deadlock:
            return False
        self._active_deadlock = fingerprint
        self.deadlock_incidents += 1
        self.deadlocks_detected += 1
        return True

    def clear_deadlock_incident(self) -> None:
        self._active_deadlock = frozenset()

    def record_deadlock_step(self) -> None:
        """Record a simulation step in which at least one deadlock cycle exists."""
        self.deadlock_steps += 1

    def record_deadlock_recovery_attempt(self) -> None:
        """Record a deadlock recovery attempt."""
        self.deadlock_recovery_attempts += 1

    def record_successful_recovery(self) -> None:
        """Record that a deadlock recovery was successful."""
        self.successful_recoveries += 1

    # ------------------------------------------------------------------
    # Path length tracking
    # ------------------------------------------------------------------

    def add_path_length(self, length: float) -> None:
        """Add movement distance observed during a simulation timestep."""
        self.total_path_length += length
        self.average_steps_per_completed = (
            self.total_path_length / self.completed_agents
            if self.completed_agents
            else 0.0
        )

    # ------------------------------------------------------------------
    # Simulation completion
    # ------------------------------------------------------------------

    def mark_complete(self, reason: str | None = None) -> None:
        """Mark the simulation as complete."""
        self.simulation_complete = True
        self.simulation_termination_reason = reason

    def mark_incomplete(self) -> None:
        """Mark the simulation as incomplete (e.g., step limit reached)."""
        self.simulation_complete = False
        self.simulation_termination_reason = None

    @property
    def completion_rate(self) -> float:
        """Percentage of agents that reached their assigned goals."""
        if self.total_agents == 0:
            return 0.0
        return round(self.completed_agents / self.total_agents * 100, 2)

    # ------------------------------------------------------------------
    # Serialization
    # ------------------------------------------------------------------

    def to_dict(self) -> dict:
        """Convert metrics to a dictionary suitable for JSON serialization."""
        return {
            "total_agents": self.total_agents,
            "total_steps": self.total_steps,
            "completed_agents": self.completed_agents,
            "completion_rate": self.completion_rate,
            "waiting_agents": self.waiting_agents,
            "blocked_agents": self.blocked_agents,
            "waiting_steps": self.waiting_steps,
            "blocked_events": self.blocked_events,
            "collisions_prevented": self.collisions_prevented,
            "deadlocks_detected": self.deadlocks_detected,
            "deadlock_recovery_attempts": self.deadlock_recovery_attempts,
            "recovery_attempts": self.deadlock_recovery_attempts,
            "successful_recoveries": self.successful_recoveries,
            "deadlock_incidents": self.deadlock_incidents,
            "deadlock_events": self.deadlock_incidents,
            "deadlock_steps": self.deadlock_steps,
            "total_path_length": self.total_path_length,
            "average_steps_per_completed": self.average_steps_per_completed,
            "simulation_complete": self.simulation_complete,
            "simulation_termination_reason": self.simulation_termination_reason,
            "execution_time": round(self.execution_time, 6),
            # Compatibility alias retained for older experiment consumers.
            "blocked_steps": self.blocked_events,
        }

    @classmethod
    def from_dict(cls, data: dict) -> SimulationMetrics:
        """Create a SimulationMetrics instance from a dictionary."""
        instance = cls()
        field_names = {item.name for item in fields(cls)}
        for key, value in data.items():
            if key in field_names:
                setattr(instance, key, value)
        return instance

    def __repr__(self) -> str:
        return (
            f"SimulationSteps={self.total_steps}, "
            f"Completed={self.completed_agents}, "
            f"Waiting={self.waiting_agents}, "
            f"Blocked={self.blocked_agents}, "
            f"CollisionsPrevented={self.collisions_prevented}, "
            f"Deadlocks={self.deadlocks_detected}, "
            f"Recoveries={self.successful_recoveries}/{self.deadlock_recovery_attempts}"
        )
