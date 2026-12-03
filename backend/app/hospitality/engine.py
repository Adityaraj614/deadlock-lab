from __future__ import annotations

import time
from typing import Optional

from app.algorithms.reservation_table import ReservationTable
from app.hospitality.models import (
    CongestionSpot,
    CustomerRequest,
    GridPoint,
    HospitalityState,
    HospitalityStrategy,
    ResourceStation,
    ServiceAgent,
    ServiceTarget,
    StepEvent,
    WaitForEdge,
    YieldAction,
)
from app.hospitality.planner import (
    DIRECTIONS,
    GridCoord,
    detect_wait_for_cycles,
    find_space_time_path,
    manhattan,
    reserve_path,
)

AGING_INTERVAL_STEPS = 6

ROLE_AFFINITY: dict[str, set[str]] = {
    "concierge": {"front_desk", "desk", "concierge"},
    "room service": {"elevator", "room service"},
    "housekeeping": {"linen", "housekeeping"},
    "porter": {"elevator", "porter"},
    "busser": {"dish", "bussing"},
    "server": {"kitchen", "bar", "food delivery", "vip order", "priority food", "drink service"},
    "lead server": {"kitchen", "bar", "food delivery", "vip order", "priority food", "drink service"},
    "runner": {"kitchen", "bar", "food delivery", "vip order", "priority food", "drink service"},
}


def is_role_specialist(agent: ServiceAgent, req: CustomerRequest, station: ResourceStation) -> bool:
    """Return True if the agent's hospitality role matches the request or station."""
    affinities = ROLE_AFFINITY.get(agent.role.strip().lower())
    if not affinities:
        return True
    candidates = {
        station.id.strip().lower(),
        station.kind.strip().lower(),
        req.request_type.strip().lower(),
    }
    return bool(affinities & candidates)


class HospitalityEngine:
    """Domain-specific multi-agent hospitality simulation engine."""

    def __init__(self, initial_state: HospitalityState) -> None:
        self.initial_state = initial_state.model_copy(deep=True)
        self.state = initial_state.model_copy(deep=True)
        self._obstacle_set: set[GridCoord] = {(o.x, o.y) for o in self.state.obstacles}
        self._passing_bay_set: set[GridCoord] = {(b.x, b.y) for b in self.state.passing_bays}
        self._congestion_counts: dict[GridCoord, int] = {}
        self._next_custom_request_seq = 900
        self._active_deadlock_key: frozenset[str] = frozenset()
        self._last_recovery_board_sig: tuple[tuple[str, int, int], ...] | None = None
        self._stalled_cycle_steps = 0
        self._started_at: float | None = None
        self._ended_at: float | None = None
        self._paused_at: float | None = None
        self._paused_duration: float = 0.0
        self.log_event(
            f"Loaded {self.state.map_name} ({self.state.facility_type.value}) · "
            f"strategy: {self.state.strategy.upper()}"
        )
        self._update_efficiency_metrics()

    def set_strategy(self, strategy: str | HospitalityStrategy) -> None:
        strategy_enum = (
            strategy
            if isinstance(strategy, HospitalityStrategy)
            else HospitalityStrategy(str(strategy).lower())
        )
        self.state.strategy = strategy_enum.value

    def log_event(self, message: str, kind: str = "info") -> None:
        self.state.events.insert(0, StepEvent(step=self.state.current_step, message=message, kind=kind))
        if len(self.state.events) > 40:
            self.state.events = self.state.events[:40]

    def _station_by_id(self, station_id: str) -> ResourceStation | None:
        return next((s for s in self.state.stations if s.id == station_id), None)

    def _target_by_id(self, target_id: str) -> ServiceTarget | None:
        return next((t for t in self.state.targets if t.id == target_id), None)

    def _request_by_id(self, request_id: str | None) -> CustomerRequest | None:
        if request_id is None:
            return None
        return next((r for r in self.state.requests if r.id == request_id), None)

    def _agent_by_id(self, agent_id: str | None) -> ServiceAgent | None:
        if agent_id is None:
            return None
        return next((a for a in self.state.agents if a.id == agent_id), None)

    def _start_clock(self) -> None:
        if self._started_at is None:
            self._started_at = time.perf_counter()

    def _update_execution_time(self) -> None:
        if self._started_at is None:
            self.state.metrics.execution_time = 0.0
            return
        end = self._ended_at if self._ended_at is not None else time.perf_counter()
        paused = self._paused_duration
        if self._paused_at is not None:
            paused += max(0.0, end - self._paused_at)
        self.state.metrics.execution_time = round(max(0.0, end - self._started_at - paused), 6)

    def pause(self) -> HospitalityState:
        if self.state.status in ("running", "ready"):
            self.state.status = "paused"
            if self._started_at is not None and self._paused_at is None:
                self._paused_at = time.perf_counter()
            self.log_event(f"Simulation paused at step {self.state.current_step}")
        self._update_execution_time()
        return self.state

    def resume(self) -> HospitalityState:
        if self.state.status == "paused":
            if self._paused_at is not None:
                self._paused_duration += max(0.0, time.perf_counter() - self._paused_at)
                self._paused_at = None
            self.state.status = "running"
            self.log_event(f"Simulation resumed at step {self.state.current_step}")
        self._update_execution_time()
        return self.state

    def inject_request(
        self,
        *,
        target_id: str | None = None,
        station_id: str | None = None,
        priority: int = 2,
        label: str | None = None,
        request_type: str | None = None,
    ) -> CustomerRequest:
        if not self.state.targets or not self.state.stations:
            raise ValueError("Scenario has no targets or stations")

        target = (
            self._target_by_id(target_id)
            if target_id is not None
            else self.state.targets[self._next_custom_request_seq % len(self.state.targets)]
        )
        if target is None:
            raise ValueError(f"Unknown service target '{target_id}'")

        station = (
            self._station_by_id(station_id)
            if station_id is not None
            else self.state.stations[self._next_custom_request_seq % len(self.state.stations)]
        )
        if station is None:
            raise ValueError(f"Unknown resource station '{station_id}'")

        if priority < 1:
            raise ValueError("priority must be at least 1")

        seq = self._next_custom_request_seq
        self._next_custom_request_seq += 1

        if label:
            resolved_label = label.strip()
        elif self.state.facility_type.value == "restaurant":
            resolved_label = "Rush Table Order" if priority == 1 else "Fresh Dish Order"
        else:
            resolved_label = "Express Guest Request" if priority == 1 else "Room Supply Request"

        if request_type:
            resolved_type = request_type.strip()
        elif station.kind == "bar":
            resolved_type = "Drink Service"
        elif station.kind == "dish":
            resolved_type = "Bussing"
        elif station.kind == "linen":
            resolved_type = "Housekeeping"
        elif station.kind == "desk":
            resolved_type = "Concierge"
        elif station.kind == "elevator":
            resolved_type = "Room Service"
        else:
            resolved_type = "VIP Order" if priority == 1 else "Food Delivery"

        req = CustomerRequest(
            id=f"REQ-{seq}",
            label=resolved_label,
            request_type=resolved_type,
            target_id=target.id,
            station_id=station.id,
            priority=priority,
            effective_priority=float(priority),
            created_step=self.state.current_step,
            status="pending",
        )
        self.state.requests.append(req)
        self.state.metrics.total_requests = len(self.state.requests)
        if self.state.status == "completed":
            self.state.status = "ready"
            self._ended_at = None
        self._update_efficiency_metrics()
        self.log_event(f"New request {req.id}: {req.label} → {target.label} via {station.name}")
        return req

    def _compute_effective_priority(self, req: CustomerRequest) -> float:
        age = max(0, self.state.current_step - req.created_step)
        aged = max(0.0, float(req.priority) - (age / AGING_INTERVAL_STEPS))
        req.effective_priority = round(aged, 3)
        return req.effective_priority

    def refresh_pending_priorities(self) -> list[CustomerRequest]:
        """Recompute effective_priority for all currently released pending requests."""
        pending = [
            r
            for r in self.state.requests
            if r.status == "pending" and r.created_step <= self.state.current_step
        ]
        for req in pending:
            self._compute_effective_priority(req)
        return pending

    def _apply_assignment(
        self,
        agent: ServiceAgent,
        req: CustomerRequest,
        station: ResourceStation,
        target: ServiceTarget,
    ) -> None:
        """Bind a validated idle agent to a pending request."""
        agent.assigned_request_id = req.id
        agent.phase = "to_station"
        agent.status = "moving"
        req.status = "assigned"
        req.assigned_agent_id = agent.id
        req.started_step = self.state.current_step
        specialist_tag = "" if is_role_specialist(agent, req, station) else " [fallback]"
        self.log_event(
            f"{agent.id} ({agent.role}) assigned {req.id} ({req.label}) "
            f"→ {station.code} → {target.id}{specialist_tag}"
        )

    def assign_request(self, agent_id: str, request_id: str) -> bool:
        """Controlled extension point to assign a single (agent, request) pair safely."""
        agent = self._agent_by_id(agent_id)
        req = self._request_by_id(request_id)
        if agent is None or req is None:
            return False
        if agent.phase != "idle" or agent.assigned_request_id is not None:
            return False
        if req.status != "pending" or req.assigned_agent_id is not None:
            return False
        if req.created_step > self.state.current_step:
            return False
        station = self._station_by_id(req.station_id)
        target = self._target_by_id(req.target_id)
        if station is None or target is None:
            return False
        self._compute_effective_priority(req)
        self._apply_assignment(agent, req, station, target)
        return True

    def allocate_requests(self) -> None:
        """Assign pending requests using priority aging and role-aware matching."""
        pending = self.refresh_pending_priorities()
        pending.sort(key=lambda r: (r.effective_priority or float(r.priority), r.created_step, r.id))

        for req in pending:
            idle_agents = [
                a for a in self.state.agents if a.phase == "idle" and a.assigned_request_id is None
            ]
            if not idle_agents:
                break

            station = self._station_by_id(req.station_id)
            target = self._target_by_id(req.target_id)
            if not station or not target:
                continue

            idle_agents.sort(
                key=lambda a: (
                    0 if is_role_specialist(a, req, station) else 1,
                    manhattan((a.x, a.y), (station.x, station.y))
                    + manhattan((station.x, station.y), (target.x, target.y)),
                    a.priority,
                    a.id,
                )
            )

            self._apply_assignment(idle_agents[0], req, station, target)

    def _station_dock_destination(
        self,
        agent: ServiceAgent,
        station: ResourceStation,
        occupied_by_serving: set[GridCoord],
    ) -> GridCoord:
        """Choose station cell or an adjacent open pass slot when capacity > 1."""
        station_pos = (station.x, station.y)
        if station_pos not in occupied_by_serving:
            return station_pos

        if station.capacity > 1 and len(station.active_agent_ids) < station.capacity:
            # Target an adjacent walkable cell around the multi-capacity station
            best: GridCoord | None = None
            best_dist = 10**9
            for dx, dy in DIRECTIONS:
                nx, ny = station.x + dx, station.y + dy
                if not (0 <= nx < self.state.grid_width and 0 <= ny < self.state.grid_height):
                    continue
                if (nx, ny) in self._obstacle_set or (nx, ny) in occupied_by_serving:
                    continue
                d = manhattan((agent.x, agent.y), (nx, ny))
                if d < best_dist:
                    best_dist = d
                    best = (nx, ny)
            if best is not None:
                return best

        return station_pos

    def _enter_station_if_ready(
        self,
        agent: ServiceAgent,
        station: ResourceStation,
        occupied_map: dict[GridCoord, ServiceAgent],
    ) -> str:
        """Attempt to acquire a station service slot.

        Returns ``'acquired'``, ``'queued'``, or ``'approaching'``.
        """
        at_station_tile = agent.x == station.x and agent.y == station.y
        adjacent_to_station = manhattan((agent.x, agent.y), (station.x, station.y)) == 1
        station_occupant = occupied_map.get((station.x, station.y))

        # Adjacent slot acquisition: allowed when station tile is occupied by an active
        # serving agent and the station still has spare capacity (> 1).
        can_parallel_dock = (
            adjacent_to_station
            and station.capacity > 1
            and station_occupant is not None
            and station_occupant.phase == "at_station"
            and len(station.active_agent_ids) < station.capacity
        )

        if at_station_tile or can_parallel_dock:
            if len(station.active_agent_ids) < station.capacity:
                station.active_agent_ids.append(agent.id)
                agent.phase = "at_station"
                agent.status = "serving"
                agent.dwell_remaining = station.dwell_steps
                req = self._request_by_id(agent.assigned_request_id)
                if req:
                    req.status = "picking_up"
                return "acquired"
            station.queue_agent_ids.append(agent.id)
            self.state.metrics.resource_waits += 1
            agent.status = "waiting"
            return "queued"

        if (
            adjacent_to_station
            and len(station.active_agent_ids) >= station.capacity
            and station_occupant is not None
        ):
            station.queue_agent_ids.append(agent.id)
            self.state.metrics.resource_waits += 1
            agent.status = "waiting"
            return "queued"

        return "approaching"

    def _corridor_clearance_cooldown(
        self,
        yielding: ServiceAgent,
        partner: ServiceAgent | None,
    ) -> int:
        """Scale yield cooldown so the partner can clear narrow corridors."""
        if partner is None or not partner.planned_path:
            return 3

        narrow_cells = 0
        for pt in partner.planned_path[:8]:
            walkable_neighbors = 0
            for dx, dy in DIRECTIONS:
                nx, ny = pt.x + dx, pt.y + dy
                if (
                    0 <= nx < self.state.grid_width
                    and 0 <= ny < self.state.grid_height
                    and (nx, ny) not in self._obstacle_set
                ):
                    walkable_neighbors += 1
            if walkable_neighbors <= 2:
                narrow_cells += 1

        dist_to_yielding = manhattan((partner.x, partner.y), (yielding.x, yielding.y))
        return max(3, min(8, narrow_cells + dist_to_yielding + 1))

    def _free_neighbors(
        self,
        pos: GridCoord,
        occupied: set[GridCoord],
        forbidden: set[GridCoord] | None = None,
    ) -> list[GridCoord]:
        forb = forbidden or set()
        cells: list[GridCoord] = []
        for dx, dy in DIRECTIONS:
            nx, ny = pos[0] + dx, pos[1] + dy
            if not (0 <= nx < self.state.grid_width and 0 <= ny < self.state.grid_height):
                continue
            if (nx, ny) in self._obstacle_set or (nx, ny) in occupied or (nx, ny) in forb:
                continue
            cells.append((nx, ny))
        return cells

    def _walkable_degree(self, pos: GridCoord) -> int:
        count = 0
        for dx, dy in DIRECTIONS:
            nx, ny = pos[0] + dx, pos[1] + dy
            if (
                0 <= nx < self.state.grid_width
                and 0 <= ny < self.state.grid_height
                and (nx, ny) not in self._obstacle_set
            ):
                count += 1
        return count

    def _recover_from_deadlock(
        self,
        cycle_ids: list[str],
        proposals: dict[str, GridCoord],
        blocked_agents: set[str],
    ) -> YieldAction | None:
        """Attempt 1-step lateral/passing-bay yield, then 2-step lookahead fallback."""
        cycle_agents = [a for a in self.state.agents if a.id in cycle_ids]
        cycle_agents.sort(key=lambda a: (-a.priority, a.id))
        occupied: set[GridCoord] = {(a.x, a.y) for a in self.state.agents}

        # Pass 1: 1-step lateral or passing-bay yield off partner's planned path.
        for yielding in cycle_agents:
            others = [a for a in cycle_agents if a.id != yielding.id]
            other_path_cells = {
                (pt.x, pt.y) for other in others for pt in other.planned_path
            }
            candidates = self._free_neighbors((yielding.x, yielding.y), occupied)
            scored: list[tuple[float, GridCoord]] = []
            for nx, ny in candidates:
                is_bay = (nx, ny) in self._passing_bay_set
                blocks_other = (nx, ny) in other_path_cells
                # Prefer passing bays and cells off other cycle agents' paths.
                if blocks_other and not is_bay:
                    continue
                deg = self._walkable_degree((nx, ny))
                score = (-50.0 if is_bay else 0.0) - deg * 0.2
                scored.append((score, (nx, ny)))

            if scored:
                scored.sort(key=lambda item: (item[0], item[1][0], item[1][1]))
                best = scored[0][1]
                partner = next(
                    (
                        other
                        for other in others
                        if proposals.get(other.id) == (yielding.x, yielding.y)
                    ),
                    others[0] if others else None,
                )
                proposals[yielding.id] = best
                blocked_agents.discard(yielding.id)
                yielding.yield_cooldown = self._corridor_clearance_cooldown(yielding, partner)
                if partner and proposals.get(partner.id) == (yielding.x, yielding.y):
                    blocked_agents.discard(partner.id)

                used_bay = best in self._passing_bay_set
                bay_note = " (passing bay)" if used_bay else ""
                self.log_event(
                    f"Deadlock resolved: {yielding.id} yielded to ({best[0]}, {best[1]}){bay_note}",
                    "recovery",
                )
                return YieldAction(
                    agent_id=yielding.id,
                    from_pos=GridPoint(x=yielding.x, y=yielding.y),
                    to_pos=GridPoint(x=best[0], y=best[1]),
                    reason=f"Yielded to passing alcove" if used_bay else "Lateral yield recovery",
                    used_passing_bay=used_bay,
                )

        # Pass 2: 2-step lookahead recovery fallback.
        # 2A: Chain yield — cycle agent nudges an adjacent non-serving blocker into its escape cell.
        agent_at: dict[GridCoord, ServiceAgent] = {(a.x, a.y): a for a in self.state.agents}
        for yielding in cycle_agents:
            others = [a for a in cycle_agents if a.id != yielding.id]
            for dx, dy in DIRECTIONS:
                bx, by = yielding.x + dx, yielding.y + dy
                if not (0 <= bx < self.state.grid_width and 0 <= by < self.state.grid_height):
                    continue
                if (bx, by) in self._obstacle_set:
                    continue
                blocker = agent_at.get((bx, by))
                if blocker is None or blocker.id in cycle_ids or blocker.phase == "at_station":
                    continue
                escapes = self._free_neighbors(
                    (blocker.x, blocker.y),
                    occupied,
                    forbidden={(yielding.x, yielding.y)},
                )
                if escapes:
                    escapes.sort(key=lambda c: (0 if c in self._passing_bay_set else 1, c[0], c[1]))
                    esc = escapes[0]
                    proposals[blocker.id] = esc
                    proposals[yielding.id] = (bx, by)
                    blocked_agents.discard(blocker.id)
                    blocked_agents.discard(yielding.id)
                    blocker.yield_cooldown = 2
                    partner = next(
                        (o for o in others if proposals.get(o.id) == (yielding.x, yielding.y)),
                        others[0] if others else None,
                    )
                    yielding.yield_cooldown = self._corridor_clearance_cooldown(yielding, partner)
                    if partner and proposals.get(partner.id) == (yielding.x, yielding.y):
                        blocked_agents.discard(partner.id)
                    self.log_event(
                        f"2-step chain recovery: {blocker.id} → ({esc[0]}, {esc[1]}), "
                        f"{yielding.id} → ({bx}, {by})",
                        "recovery",
                    )
                    return YieldAction(
                        agent_id=yielding.id,
                        from_pos=GridPoint(x=yielding.x, y=yielding.y),
                        to_pos=GridPoint(x=bx, y=by),
                        reason="2-step chain yield recovery",
                        used_passing_bay=(bx, by) in self._passing_bay_set,
                    )

        # 2B: Coordinated 2-step corridor retreat toward an open junction or passing bay.
        for yielding in cycle_agents:
            others = [a for a in cycle_agents if a.id != yielding.id]
            free_adj = self._free_neighbors((yielding.x, yielding.y), occupied)
            retreat_candidates: list[tuple[float, GridCoord]] = []
            for rx, ry in free_adj:
                # Look 1 step further from (rx, ry): does it reach a passing bay or open cell?
                hop2 = self._free_neighbors(
                    (rx, ry),
                    occupied - {(yielding.x, yielding.y)},
                    forbidden={(yielding.x, yielding.y)},
                )
                reaches_bay = (rx, ry) in self._passing_bay_set or any(
                    c in self._passing_bay_set for c in hop2
                )
                reaches_open = self._walkable_degree((rx, ry)) >= 3 or any(
                    self._walkable_degree(c) >= 3 for c in hop2
                )
                if reaches_bay or reaches_open or hop2:
                    score = (-50.0 if reaches_bay else (-20.0 if reaches_open else 0.0)) - len(hop2)
                    retreat_candidates.append((score, (rx, ry)))

            if retreat_candidates:
                retreat_candidates.sort(key=lambda item: (item[0], item[1][0], item[1][1]))
                retreat = retreat_candidates[0][1]
                partner = next(
                    (o for o in others if proposals.get(o.id) == (yielding.x, yielding.y)),
                    others[0] if others else None,
                )
                proposals[yielding.id] = retreat
                blocked_agents.discard(yielding.id)
                yielding.yield_cooldown = self._corridor_clearance_cooldown(yielding, partner)
                if partner and proposals.get(partner.id) == (yielding.x, yielding.y):
                    blocked_agents.discard(partner.id)
                self.log_event(
                    f"2-step corridor retreat: {yielding.id} backed to ({retreat[0]}, {retreat[1]})",
                    "recovery",
                )
                return YieldAction(
                    agent_id=yielding.id,
                    from_pos=GridPoint(x=yielding.x, y=yielding.y),
                    to_pos=GridPoint(x=retreat[0], y=retreat[1]),
                    reason="2-step corridor retreat recovery",
                    used_passing_bay=retreat in self._passing_bay_set,
                )

        return None

    def _update_efficiency_metrics(self) -> None:
        completed = [r for r in self.state.requests if r.status == "completed"]
        total = len(self.state.requests)
        avg_service = (
            sum((r.completed_step or 0) - r.created_step for r in completed) / len(completed)
            if completed
            else 0.0
        )
        max_possible_steps = max(1, self.state.current_step * max(1, len(self.state.agents)))

        m = self.state.metrics
        m.total_steps = self.state.current_step
        m.requests_completed = len(completed)
        m.total_requests = total
        m.completion_rate = round((len(completed) / total) * 100) if total else 0
        m.avg_service_time = round(avg_service, 1)
        m.waiting_agents = sum(1 for a in self.state.agents if a.status == "waiting")
        m.blocked_agents = sum(1 for a in self.state.agents if a.status == "deadlocked")
        m.agent_utilization = (
            round((m.active_agent_steps / max_possible_steps) * 100)
            if self.state.current_step
            else 0
        )
        self.state.hotspots = [
            CongestionSpot(x=coord[0], y=coord[1], count=count)
            for coord, count in sorted(self._congestion_counts.items())
            if count >= 3
        ]
        self._update_execution_time()

    def step(self) -> HospitalityState:
        """Advance the hospitality simulation by one deterministic timestep."""
        if self.state.status in ("completed", "max_steps_reached", "deadlocked", "paused"):
            self._update_execution_time()
            return self.state

        self._start_clock()
        self.state.status = "running"
        self.state.current_step += 1
        self.state.deadlock_cycle_ids = []
        self.state.wait_for_edges = []
        self.state.yield_action = None
        self.state.narration = ""

        # 1. Allocate pending requests (RL dispatches via assign_request() prior to step).
        if self.state.strategy == "rl":
            self.refresh_pending_priorities()
        else:
            self.allocate_requests()

        # 2. Process station dwell timers & clear queue snapshots.
        for station in self.state.stations:
            station.queue_agent_ids = []

        for agent in self.state.agents:
            if agent.yield_cooldown > 0:
                agent.yield_cooldown -= 1

            if agent.phase == "at_station":
                req = self._request_by_id(agent.assigned_request_id)
                station = self._station_by_id(req.station_id) if req else None
                if not req or not station:
                    agent.phase = "idle"
                    agent.status = "idle"
                    continue
                agent.dwell_remaining -= 1
                if agent.dwell_remaining <= 0:
                    station.active_agent_ids = [
                        aid for aid in station.active_agent_ids if aid != agent.id
                    ]
                    station.total_served += 1
                    agent.phase = "to_target"
                    agent.carrying_label = req.label
                    req.status = "delivering"
                    target = self._target_by_id(req.target_id)
                    self.log_event(
                        f"{agent.id} picked up {req.id} at {station.name}, "
                        f"heading to {target.label if target else req.target_id}"
                    )
                else:
                    agent.status = "serving"

        # 3. Space-time path planning & station slot acquisition.
        strategy = self.state.strategy
        use_reservation = strategy in ("full", "reservation", "rl")
        use_deadlock_recovery = strategy in ("full", "deadlock", "rl")
        use_priority = strategy in ("full", "priority", "rl")

        reservation_table: ReservationTable | None = None
        if use_reservation:
            reservation_table = ReservationTable(
                grid_width=self.state.grid_width,
                grid_height=self.state.grid_height,
                max_time=self.state.current_step + 64,
            )

        occupied_map: dict[GridCoord, ServiceAgent] = {(a.x, a.y): a for a in self.state.agents}
        serving_cells: set[GridCoord] = {
            (a.x, a.y) for a in self.state.agents if a.phase == "at_station"
        }
        idle_stationary_cells: set[GridCoord] = {
            (a.x, a.y)
            for a in self.state.agents
            if a.phase == "idle" and a.x == a.home_x and a.y == a.home_y
        }

        # Pre-reserve cells occupied by stationary serving or yielding agents.
        if reservation_table is not None:
            for agent in self.state.agents:
                if agent.phase == "at_station":
                    for dt in range(1, max(2, agent.dwell_remaining + 1)):
                        reservation_table.reserve_vertex(
                            agent_pos := GridPoint(x=agent.x, y=agent.y),
                            self.state.current_step + dt,
                            agent.id,
                        )
                elif agent.yield_cooldown > 0:
                    for dt in range(1, agent.yield_cooldown + 1):
                        reservation_table.reserve_vertex(
                            GridPoint(x=agent.x, y=agent.y),
                            self.state.current_step + dt,
                            agent.id,
                        )

        proposals: dict[str, GridCoord] = {}
        sorted_agents = sorted(
            self.state.agents,
            key=lambda a: (a.priority if use_priority else 0, a.id),
        )

        for agent in sorted_agents:
            cur_pos = (agent.x, agent.y)
            if agent.phase == "at_station":
                proposals[agent.id] = cur_pos
                agent.planned_path = []
                continue

            if agent.yield_cooldown > 0:
                proposals[agent.id] = cur_pos
                agent.status = "waiting"
                agent.planned_path = []
                continue

            dest_coord: GridCoord | None = None
            station_target: ResourceStation | None = None

            if agent.phase == "to_station":
                req = self._request_by_id(agent.assigned_request_id)
                station_target = self._station_by_id(req.station_id) if req else None
                if station_target is not None:
                    slot_state = self._enter_station_if_ready(agent, station_target, occupied_map)
                    if slot_state in ("acquired", "queued"):
                        proposals[agent.id] = cur_pos
                        agent.planned_path = (
                            [] if slot_state == "acquired" else [GridPoint(x=station_target.x, y=station_target.y)]
                        )
                        if reservation_table is not None:
                            reservation_table.reserve_vertex(
                                GridPoint(x=agent.x, y=agent.y),
                                self.state.current_step + 1,
                                agent.id,
                            )
                        continue
                    dest_coord = self._station_dock_destination(agent, station_target, serving_cells)

            elif agent.phase == "to_target":
                req = self._request_by_id(agent.assigned_request_id)
                target = self._target_by_id(req.target_id) if req else None
                if target is not None:
                    dest_coord = (target.x, target.y)

            elif agent.phase == "idle" and (agent.x != agent.home_x or agent.y != agent.home_y):
                dest_coord = (agent.home_x, agent.home_y)

            if dest_coord is None:
                proposals[agent.id] = cur_pos
                agent.status = "idle"
                agent.planned_path = []
                continue

            hard_blocks = self._obstacle_set | (serving_cells - {cur_pos})
            # If target is occupied by a serving agent, allow routing next to it unless
            # it is strictly blocked; otherwise avoid active serving stations.
            if dest_coord in hard_blocks:
                hard_blocks = hard_blocks - {dest_coord}

            soft_blocks = idle_stationary_cells - {cur_pos, dest_coord}
            path = find_space_time_path(
                cur_pos,
                dest_coord,
                self.state.grid_width,
                self.state.grid_height,
                hard_blocks,
                soft_blocked=soft_blocks,
                reservation_table=reservation_table,
                start_step=self.state.current_step,
                agent_id=agent.id,
                allow_wait=use_reservation,
            )

            # Fallback to spatial intent if space-time search could not resolve within horizon
            # so deadlock/conflict detectors can still inspect the blockage.
            if path is None and use_reservation:
                path = find_space_time_path(
                    cur_pos,
                    dest_coord,
                    self.state.grid_width,
                    self.state.grid_height,
                    self._obstacle_set,
                    soft_blocked=None,
                    reservation_table=None,
                    start_step=self.state.current_step,
                    agent_id=agent.id,
                    allow_wait=False,
                )

            if path and len(path) > 1:
                next_cell = path[1]
                proposals[agent.id] = next_cell
                agent.planned_path = [GridPoint(x=px, y=py) for px, py in path[1:]]
                if reservation_table is not None:
                    reserve_path(
                        reservation_table,
                        agent.id,
                        path,
                        start_step=self.state.current_step,
                        horizon=8,
                    )
            else:
                proposals[agent.id] = cur_pos
                agent.planned_path = []

        # 4. Conflict arbitration (vertex, edge swap, occupied stationary).
        current_pos_map: dict[GridCoord, str] = {(a.x, a.y): a.id for a in self.state.agents}
        agent_positions: dict[str, GridCoord] = {a.id: (a.x, a.y) for a in self.state.agents}
        blocked_agents: set[str] = set()
        collision_events_this_step: set[str] = set()

        target_counts: dict[GridCoord, list[ServiceAgent]] = {}
        for agent in self.state.agents:
            prop = proposals[agent.id]
            target_counts.setdefault(prop, []).append(agent)

        shared_dest_groups: list[tuple[GridCoord, list[ServiceAgent]]] = []
        for dest, contenders in target_counts.items():
            movers = [a for a in contenders if proposals[a.id] != (a.x, a.y)]
            if len(contenders) > 1 and movers:
                # If a stationary agent is holding `dest`, movers cannot displace it.
                if len(movers) < len(contenders):
                    for m in movers:
                        blocked_agents.add(m.id)
                        collision_events_this_step.add(m.id)
                else:
                    movers.sort(key=lambda a: (a.priority if use_priority else 0, a.id))
                    for loser in movers[1:]:
                        blocked_agents.add(loser.id)
                        collision_events_this_step.add(loser.id)
                    shared_dest_groups.append((dest, movers))

        # Head-on swaps (A -> B and B -> A)
        head_on_pairs: list[tuple[str, str]] = []
        agents_list = self.state.agents
        for i in range(len(agents_list)):
            for j in range(i + 1, len(agents_list)):
                a = agents_list[i]
                b = agents_list[j]
                if proposals[a.id] == (b.x, b.y) and proposals[b.id] == (a.x, a.y):
                    blocked_agents.add(a.id)
                    blocked_agents.add(b.id)
                    collision_events_this_step.add(f"{a.id}<->{b.id}")
                    head_on_pairs.append((a.id, b.id))

        # Propagate occupied-destination blocking.
        changed = True
        while changed:
            changed = False
            for agent in agents_list:
                if agent.id in blocked_agents:
                    continue
                prop = proposals[agent.id]
                if prop == (agent.x, agent.y):
                    continue
                occ_id = current_pos_map.get(prop)
                if occ_id and occ_id != agent.id:
                    occ_agent = self._agent_by_id(occ_id)
                    occ_prop = proposals[occ_id]
                    occ_staying = (occ_id in blocked_agents) or (
                        occ_agent is not None and occ_prop == (occ_agent.x, occ_agent.y)
                    )
                    if occ_staying:
                        blocked_agents.add(agent.id)
                        collision_events_this_step.add(agent.id)
                        changed = True

        # 5. Polite idle-agent yielding (DEC0UPLED from deadlock-recovery mode so RESERVATION
        #    and FULL never stall behind parked idle bots).
        occupied_now = set(current_pos_map.keys())
        for agent in agents_list:
            if agent.phase == "idle" or agent.id not in blocked_agents:
                continue
            prop = proposals[agent.id]
            blocker_id = current_pos_map.get(prop)
            if not blocker_id or blocker_id == agent.id:
                continue
            blocker = self._agent_by_id(blocker_id)
            if (
                blocker is not None
                and blocker.phase == "idle"
                and blocker.assigned_request_id is None
                and blocker.yield_cooldown == 0
                and proposals[blocker.id] == (blocker.x, blocker.y)
            ):
                active_paths = {
                    (pt.x, pt.y)
                    for other in agents_list
                    if other.id != blocker.id
                    for pt in other.planned_path[:4]
                }
                free_spots = self._free_neighbors(
                    (blocker.x, blocker.y),
                    occupied_now,
                    forbidden={prop},
                )
                if free_spots:
                    free_spots.sort(
                        key=lambda c: (
                            0 if c in self._passing_bay_set else 1,
                            1 if c in active_paths else 0,
                            c[0],
                            c[1],
                        )
                    )
                    spot = free_spots[0]
                    proposals[blocker.id] = spot
                    occupied_now.add(spot)
                    blocked_agents.discard(blocker.id)
                    blocked_agents.discard(agent.id)
                    collision_events_this_step.discard(agent.id)
                    blocker.yield_cooldown = 1
                    self.state.yield_action = YieldAction(
                        agent_id=blocker.id,
                        from_pos=GridPoint(x=blocker.x, y=blocker.y),
                        to_pos=GridPoint(x=spot[0], y=spot[1]),
                        reason=f"Idle {blocker.id} yielded for {agent.id}",
                        used_passing_bay=spot in self._passing_bay_set,
                    )

        self.state.metrics.collisions_prevented += len(collision_events_this_step)

        # 6. Wait-for graph & shared-destination deadlock detection + recovery.
        stationary_ids = {
            a.id
            for a in agents_list
            if a.phase in ("idle", "at_station") and proposals[a.id] == (a.x, a.y)
        }
        stalled_shared_contenders: set[str] = set()
        for _, movers in shared_dest_groups:
            if all(m.id in blocked_agents for m in movers):
                stalled_shared_contenders.update(m.id for m in movers)

        cycle_ids, raw_edges = detect_wait_for_cycles(
            agent_positions,
            proposals,
            stationary_blockers=stationary_ids,
            include_shared_destinations=bool(stalled_shared_contenders),
            shared_destination_contenders=stalled_shared_contenders,
        )
        for a_id, b_id in head_on_pairs:
            if a_id not in cycle_ids:
                cycle_ids.append(a_id)
            if b_id not in cycle_ids:
                cycle_ids.append(b_id)
        cycle_ids = sorted(set(cycle_ids))

        self.state.wait_for_edges = [
            WaitForEdge(
                from_id=u,
                to_id=v,
                from_pos=GridPoint(x=agent_positions[u][0], y=agent_positions[u][1]),
                to_pos=GridPoint(x=agent_positions[v][0], y=agent_positions[v][1]),
            )
            for u, v in raw_edges
            if u in agent_positions and v in agent_positions
        ]

        recovered_this_step = False
        if len(cycle_ids) >= 2:
            self.state.deadlock_cycle_ids = list(cycle_ids)
            self.state.metrics.deadlock_steps += 1
            fingerprint = frozenset(cycle_ids)
            is_new_incident = fingerprint != self._active_deadlock_key

            if is_new_incident:
                self._active_deadlock_key = fingerprint
                self._stalled_cycle_steps = 1
                self.state.metrics.deadlocks_detected += 1
                self.state.metrics.deadlock_incidents += 1
                self.log_event(f"Deadlock detected among {', '.join(cycle_ids)}", "deadlock")
            else:
                self._stalled_cycle_steps += 1

            if use_deadlock_recovery:
                board_sig = tuple(sorted((a.id, a.x, a.y) for a in agents_list))
                if is_new_incident or board_sig != self._last_recovery_board_sig:
                    if is_new_incident:
                        self.state.metrics.recovery_attempts += 1
                    self._last_recovery_board_sig = board_sig
                    yield_act = self._recover_from_deadlock(cycle_ids, proposals, blocked_agents)
                    if yield_act is not None:
                        recovered_this_step = True
                        self.state.yield_action = yield_act
                        self.state.metrics.successful_recoveries += 1
                        self._active_deadlock_key = frozenset()
                        self._last_recovery_board_sig = None
                        self._stalled_cycle_steps = 0
                        self.state.narration = (
                            f"{yield_act.agent_id} yielded ({yield_act.from_pos.x},{yield_act.from_pos.y}) → "
                            f"({yield_act.to_pos.x},{yield_act.to_pos.y})"
                        )
            else:
                for cid in cycle_ids:
                    ag = self._agent_by_id(cid)
                    if ag:
                        ag.status = "deadlocked"
                self.state.narration = f"Unresolved deadlock among {', '.join(cycle_ids)}"
        else:
            self._active_deadlock_key = frozenset()
            self._last_recovery_board_sig = None
            self._stalled_cycle_steps = 0

        # 7. Apply conflict-free movements & complete deliveries.
        moved_count = 0
        for agent in agents_list:
            prop = proposals[agent.id]
            moving = prop != (agent.x, agent.y)

            if moving and agent.id not in blocked_agents:
                agent.x, agent.y = prop
                agent.steps_moved += 1
                moved_count += 1
                self.state.metrics.total_path_length += 1
                if agent.phase != "at_station":
                    agent.status = "delivering" if agent.phase == "to_target" else "moving"
                self._congestion_counts[prop] = self._congestion_counts.get(prop, 0) + 1
            elif agent.phase not in ("idle", "at_station"):
                if agent.id in cycle_ids and not recovered_this_step:
                    agent.status = "deadlocked"
                else:
                    agent.status = "waiting"
                agent.steps_waiting += 1
                self.state.metrics.waiting_steps += 1
                self.state.metrics.blocked_events += 1

            if agent.phase != "idle":
                self.state.metrics.active_agent_steps += 1

            if agent.phase == "to_target":
                req = self._request_by_id(agent.assigned_request_id)
                target = self._target_by_id(req.target_id) if req else None
                if req and target and (agent.x, agent.y) == (target.x, target.y):
                    req.status = "completed"
                    req.completed_step = self.state.current_step
                    agent.phase = "idle"
                    agent.status = "completed"
                    agent.assigned_request_id = None
                    agent.carrying_label = None
                    agent.planned_path = []
                    self.log_event(
                        f"{agent.id} completed {req.id} at {target.label} (step {self.state.current_step})",
                        "success",
                    )

        # 8. Update efficiency metrics & termination checks.
        self._update_efficiency_metrics()

        all_done = all(r.status == "completed" for r in self.state.requests)
        if all_done and self.state.requests:
            self.state.status = "completed"
            self._ended_at = time.perf_counter()
            self._update_execution_time()
            self.state.narration = (
                f"All {len(self.state.requests)} requests completed in {self.state.current_step} steps."
            )
            self.log_event(
                f"All {len(self.state.requests)} customer requests completed in {self.state.current_step} steps!",
                "success",
            )
        elif self.state.current_step >= self.state.max_steps:
            self.state.status = "max_steps_reached"
            self._ended_at = time.perf_counter()
            self._update_execution_time()
            self.state.narration = f"Reached max step limit ({self.state.max_steps})."
            self.log_event(f"Reached max step limit ({self.state.max_steps})", "warning")
        elif len(cycle_ids) >= 2 and not use_deadlock_recovery:
            # Terminate cleanly on both full-fleet deadlocks and partial deadlocks where
            # no remaining non-idle agent can make forward progress.
            all_stalled = all(
                a.phase == "idle" or a.id in cycle_ids or a.id in blocked_agents
                for a in agents_list
            )
            if all_stalled or (moved_count == 0 and self._stalled_cycle_steps >= 2):
                self.state.status = "deadlocked"
                self._ended_at = time.perf_counter()
                self._update_execution_time()
                self.log_event(
                    f"Simulation stalled in unresolved deadlock "
                    f"({self.state.strategy.upper()} lacks cycle recovery)",
                    "deadlock",
                )

        return self.state

    def run(self, steps: int | None = None) -> HospitalityState:
        limit = (
            min(self.state.max_steps, self.state.current_step + steps)
            if steps is not None
            else self.state.max_steps
        )
        while (
            self.state.current_step < limit
            and self.state.status not in ("completed", "max_steps_reached", "deadlocked", "paused")
        ):
            self.step()
        return self.state
