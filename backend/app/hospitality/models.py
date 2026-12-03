from __future__ import annotations

from enum import Enum
from typing import Literal, Optional

from pydantic import BaseModel, Field


class FacilityType(str, Enum):
    RESTAURANT = "restaurant"
    HOTEL = "hotel"


class HospitalityStrategy(str, Enum):
    FULL = "full"
    PRIORITY = "priority"
    RESERVATION = "reservation"
    DEADLOCK = "deadlock"
    RL = "rl"


class GridPoint(BaseModel):
    x: int = Field(ge=0)
    y: int = Field(ge=0)


class PassingBay(GridPoint):
    label: str = "BAY"


class HospitalityObstacle(GridPoint):
    id: str
    kind: str = "wall"
    label: Optional[str] = None


class ResourceStation(GridPoint):
    id: str
    code: str
    name: str
    kind: str
    capacity: int = Field(default=1, ge=1)
    dwell_steps: int = Field(default=1, ge=1)
    active_agent_ids: list[str] = Field(default_factory=list)
    queue_agent_ids: list[str] = Field(default_factory=list)
    total_served: int = 0


class ServiceTarget(GridPoint):
    id: str
    label: str
    kind: str = "table"


class ServiceAgent(GridPoint):
    id: str
    name: str
    role: str
    home_x: int = Field(ge=0)
    home_y: int = Field(ge=0)
    priority: int = Field(default=1, ge=1)
    status: str = "idle"
    phase: str = "idle"
    assigned_request_id: Optional[str] = None
    carrying_label: Optional[str] = None
    dwell_remaining: int = 0
    yield_cooldown: int = 0
    planned_path: list[GridPoint] = Field(default_factory=list)
    steps_moved: int = 0
    steps_waiting: int = 0


class CustomerRequest(BaseModel):
    id: str
    label: str
    request_type: str = "Standard Service"
    target_id: str
    station_id: str
    priority: int = Field(default=2, ge=1)
    effective_priority: Optional[float] = None
    created_step: int = Field(default=0, ge=0)
    status: Literal["pending", "assigned", "picking_up", "delivering", "completed"] = "pending"
    assigned_agent_id: Optional[str] = None
    started_step: Optional[int] = None
    completed_step: Optional[int] = None


class WaitForEdge(BaseModel):
    from_id: str
    to_id: str
    from_pos: GridPoint
    to_pos: GridPoint


class YieldAction(BaseModel):
    agent_id: str
    from_pos: GridPoint
    to_pos: GridPoint
    reason: str
    used_passing_bay: bool = False


class StepEvent(BaseModel):
    step: int
    message: str
    kind: str = "info"


class CongestionSpot(GridPoint):
    count: int


class HospitalityMetrics(BaseModel):
    total_steps: int = 0
    requests_completed: int = 0
    total_requests: int = 0
    completion_rate: int = 0
    avg_service_time: float = 0.0
    waiting_agents: int = 0
    blocked_agents: int = 0
    waiting_steps: int = 0
    blocked_events: int = 0
    resource_waits: int = 0
    deadlocks_detected: int = 0
    deadlock_incidents: int = 0
    deadlock_steps: int = 0
    recovery_attempts: int = 0
    successful_recoveries: int = 0
    collisions_prevented: int = 0
    total_path_length: int = 0
    agent_utilization: int = 0
    active_agent_steps: int = 0
    execution_time: float = 0.0


class HospitalityScenarioSummary(BaseModel):
    id: str
    name: str
    facility_type: FacilityType
    subtitle: str
    grid_width: int
    grid_height: int
    description: str
    agent_count: int = 0
    station_count: int = 0
    target_count: int = 0
    request_count: int = 0


class HospitalityState(BaseModel):
    map_id: str
    map_name: str
    facility_type: FacilityType
    subtitle: str
    description: str
    strategy: str
    rl_model_id: Optional[str] = None
    status: str
    current_step: int
    max_steps: int
    seed: int = 0
    grid_width: int
    grid_height: int
    passing_bays: list[PassingBay] = Field(default_factory=list)
    obstacles: list[HospitalityObstacle] = Field(default_factory=list)
    stations: list[ResourceStation] = Field(default_factory=list)
    targets: list[ServiceTarget] = Field(default_factory=list)
    agents: list[ServiceAgent] = Field(default_factory=list)
    requests: list[CustomerRequest] = Field(default_factory=list)
    deadlock_cycle_ids: list[str] = Field(default_factory=list)
    wait_for_edges: list[WaitForEdge] = Field(default_factory=list)
    yield_action: Optional[YieldAction] = None
    narration: str = ""
    hotspots: list[CongestionSpot] = Field(default_factory=list)
    events: list[StepEvent] = Field(default_factory=list)
    metrics: HospitalityMetrics = Field(default_factory=HospitalityMetrics)
