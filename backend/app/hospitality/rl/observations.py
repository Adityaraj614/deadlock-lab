"""Fixed-size CTDE observation builder and static BFS distance cache for Hospitality RL."""

from __future__ import annotations

from collections import deque
from typing import Optional

import numpy as np

from app.hospitality.engine import is_role_specialist
from app.hospitality.models import (
    CustomerRequest,
    FacilityType,
    HospitalityState,
    ResourceStation,
    ServiceAgent,
    ServiceTarget,
)
from app.hospitality.planner import DIRECTIONS, GridCoord, manhattan

MAX_AGENTS = 6
MAX_REQUESTS = 12
MAX_STATIONS = 4

AGENT_FEAT_DIM = 26
REQ_FEAT_DIM = 25
STATION_FEAT_DIM = 12
PAIR_FEAT_DIM = 4
GLOBAL_FEAT_DIM = 18
CRITIC_EXTRA_DIM = 12

OBS_DIM = (
    (MAX_AGENTS * AGENT_FEAT_DIM)
    + (MAX_REQUESTS * REQ_FEAT_DIM)
    + (MAX_STATIONS * STATION_FEAT_DIM)
    + (MAX_AGENTS * MAX_REQUESTS * PAIR_FEAT_DIM)
    + GLOBAL_FEAT_DIM
)  # 156 + 300 + 48 + 288 + 18 = 810

CRITIC_OBS_DIM = OBS_DIM + CRITIC_EXTRA_DIM  # 822

_ROLE_GROUPS: dict[str, int] = {
    "server": 0,
    "lead server": 0,
    "runner": 0,
    "busser": 1,
    "concierge": 2,
    "room service": 3,
    "housekeeping": 4,
    "porter": 5,
}
_AGENT_PHASES = ("idle", "to_station", "at_station", "to_target")
_REQ_STATUSES = ("pending", "assigned", "picking_up", "delivering")


def _compute_bfs_map(
    goal: GridCoord,
    width: int,
    height: int,
    obstacle_set: set[GridCoord],
) -> np.ndarray:
    """Compute static shortest-path grid distances from every walkable cell to *goal*."""
    inf_val = width * height + 10
    dist = np.full((height, width), inf_val, dtype=np.int32)
    gx, gy = goal
    if not (0 <= gx < width and 0 <= gy < height) or (gx, gy) in obstacle_set:
        return dist
    dist[gy, gx] = 0
    queue: deque[GridCoord] = deque([(gx, gy)])
    while queue:
        cx, cy = queue.popleft()
        nd = dist[cy, cx] + 1
        for dx, dy in DIRECTIONS:
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < width and 0 <= ny < height:
                if (nx, ny) not in obstacle_set and dist[ny, nx] > nd:
                    dist[ny, nx] = nd
                    queue.append((nx, ny))
    return dist


class HospitalityObservationBuilder:
    """Builds 810-dim actor observations, 822-dim critic observations, and stable request slots."""

    def __init__(self, max_steps: int = 120) -> None:
        self.max_steps = max_steps
        self._obstacle_set: set[GridCoord] = set()
        self._bfs_cache: dict[GridCoord, np.ndarray] = {}
        self._prev_positions: dict[str, GridCoord] = {}
        self._moved_last_step: dict[str, bool] = {}
        self._consecutive_waits: dict[str, int] = {}
        self._slot_req_ids: list[Optional[str]] = [None] * MAX_REQUESTS
        self._overflow_pending_count: int = 0

    def reset(self, state: HospitalityState, max_steps: Optional[int] = None) -> None:
        if max_steps is not None:
            self.max_steps = max_steps
        self._obstacle_set = {(o.x, o.y) for o in state.obstacles}
        self._bfs_cache.clear()
        for station in state.stations:
            self._get_bfs_map((station.x, station.y), state.grid_width, state.grid_height)
        for target in state.targets:
            self._get_bfs_map((target.x, target.y), state.grid_width, state.grid_height)
        for agent in state.agents:
            self._get_bfs_map((agent.home_x, agent.home_y), state.grid_width, state.grid_height)

        self._prev_positions = {a.id: (a.x, a.y) for a in state.agents}
        self._moved_last_step = {a.id: False for a in state.agents}
        self._consecutive_waits = {a.id: 0 for a in state.agents}
        self._slot_req_ids = [None] * MAX_REQUESTS
        self._overflow_pending_count = 0
        self.sync_request_slots(state)

    def _get_bfs_map(self, goal: GridCoord, width: int, height: int) -> np.ndarray:
        bfs = self._bfs_cache.get(goal)
        if bfs is None or bfs.shape != (height, width):
            bfs = _compute_bfs_map(goal, width, height, self._obstacle_set)
            self._bfs_cache[goal] = bfs
        return bfs

    def astar_distance(self, src: GridCoord, dst: GridCoord, width: int, height: int) -> int:
        bfs = self._get_bfs_map(dst, width, height)
        sx, sy = src
        if 0 <= sy < height and 0 <= sx < width:
            d = int(bfs[sy, sx])
            if d < width * height + 10:
                return d
        return manhattan(src, dst)

    def record_sim_step(self, state: HospitalityState) -> None:
        """Update per-agent movement and consecutive wait trackers after ``engine.step()``."""
        for agent in state.agents:
            cur = (agent.x, agent.y)
            prev = self._prev_positions.get(agent.id, cur)
            moved = cur != prev
            self._moved_last_step[agent.id] = moved
            if agent.phase in ("idle", "at_station") or moved:
                self._consecutive_waits[agent.id] = 0
            elif agent.status in ("waiting", "deadlocked"):
                self._consecutive_waits[agent.id] = self._consecutive_waits.get(agent.id, 0) + 1
            else:
                self._consecutive_waits[agent.id] = 0
            self._prev_positions[agent.id] = cur
        self.sync_request_slots(state)

    def sync_request_slots(self, state: HospitalityState) -> list[Optional[CustomerRequest]]:
        """Maintain persistent slot indices (0..MAX_REQUESTS-1) for active released requests."""
        req_by_id = {r.id: r for r in state.requests}
        for idx, rid in enumerate(self._slot_req_ids):
            if rid is None:
                continue
            req = req_by_id.get(rid)
            if req is None or req.status == "completed" or req.created_step > state.current_step:
                self._slot_req_ids[idx] = None

        in_slots = {rid for rid in self._slot_req_ids if rid is not None}
        released_active = [
            r
            for r in state.requests
            if r.status != "completed" and r.created_step <= state.current_step
        ]
        # Deterministic ordering when new requests claim free slots: pending & urgent first.
        candidates = [r for r in released_active if r.id not in in_slots]
        candidates.sort(
            key=lambda r: (
                0 if r.status == "pending" else 1,
                r.effective_priority if r.effective_priority is not None else float(r.priority),
                r.created_step,
                r.id,
            )
        )
        for req in candidates:
            try:
                free_idx = self._slot_req_ids.index(None)
            except ValueError:
                break
            self._slot_req_ids[free_idx] = req.id

        slotted_ids = {rid for rid in self._slot_req_ids if rid is not None}
        self._overflow_pending_count = sum(
            1 for r in released_active if r.status == "pending" and r.id not in slotted_ids
        )
        return [req_by_id.get(rid) if rid is not None else None for rid in self._slot_req_ids]

    def get_slot_requests(self, state: HospitalityState) -> list[Optional[CustomerRequest]]:
        return self.sync_request_slots(state)

    def _agent_destination(
        self,
        agent: ServiceAgent,
        req_by_id: dict[str, CustomerRequest],
        station_by_id: dict[str, ResourceStation],
        target_by_id: dict[str, ServiceTarget],
    ) -> GridCoord:
        if agent.phase == "to_station" and agent.assigned_request_id:
            req = req_by_id.get(agent.assigned_request_id)
            st = station_by_id.get(req.station_id) if req else None
            if st is not None:
                return (st.x, st.y)
        if agent.phase == "to_target" and agent.assigned_request_id:
            req = req_by_id.get(agent.assigned_request_id)
            tg = target_by_id.get(req.target_id) if req else None
            if tg is not None:
                return (tg.x, tg.y)
        if agent.phase == "idle":
            return (agent.home_x, agent.home_y)
        return (agent.x, agent.y)

    def build_actor_observation(
        self,
        state: HospitalityState,
        micro_step: int = 0,
    ) -> np.ndarray:
        """Build the 810-dim actor observation strictly without future-arrival leakage."""
        w, h = state.grid_width, state.grid_height
        max_w = float(max(w - 1, 1))
        max_h = float(max(h - 1, 1))
        max_grid_dist = float(max(w + h, 1))
        eff_max_steps = float(max(self.max_steps, state.max_steps, 1))

        agents = state.agents[:MAX_AGENTS]
        stations = state.stations[:MAX_STATIONS]
        slot_reqs = self.sync_request_slots(state)

        req_by_id = {r.id: r for r in state.requests}
        station_by_id = {s.id: s for s in state.stations}
        target_by_id = {t.id: t for t in state.targets}
        agent_slot_by_id = {a.id: i for i, a in enumerate(agents)}
        station_slot_by_id = {s.id: i for i, s in enumerate(stations)}
        cycle_set = set(state.deadlock_cycle_ids)

        # A. Agent block (MAX_AGENTS * 26 = 156)
        agent_block = np.zeros((MAX_AGENTS, AGENT_FEAT_DIM), dtype=np.float32)
        for i, agent in enumerate(agents):
            agent_block[i, 0] = 1.0
            agent_block[i, 1] = agent.x / max_w
            agent_block[i, 2] = agent.y / max_h
            role_idx = _ROLE_GROUPS.get(agent.role.strip().lower(), 0)
            agent_block[i, 3 + role_idx] = 1.0
            if agent.phase in _AGENT_PHASES:
                agent_block[i, 9 + _AGENT_PHASES.index(agent.phase)] = 1.0
            agent_block[i, 13] = 1.0 if agent.status == "waiting" else 0.0
            agent_block[i, 14] = 1.0 if agent.status == "deadlocked" else 0.0
            agent_block[i, 15] = 1.0 if agent.assigned_request_id is not None else 0.0
            assigned_req = req_by_id.get(agent.assigned_request_id) if agent.assigned_request_id else None
            agent_block[i, 16] = min(assigned_req.priority / 5.0, 1.0) if assigned_req else 0.0
            agent_block[i, 17] = min(self._consecutive_waits.get(agent.id, 0) / 10.0, 1.0)
            agent_block[i, 18] = min(agent.steps_waiting / eff_max_steps, 1.0)
            agent_block[i, 19] = 1.0 if self._moved_last_step.get(agent.id, False) else 0.0
            agent_block[i, 20] = min(agent.dwell_remaining / 5.0, 1.0)
            agent_block[i, 21] = min(agent.yield_cooldown / 8.0, 1.0)
            dest = self._agent_destination(agent, req_by_id, station_by_id, target_by_id)
            agent_block[i, 22] = min(self.astar_distance((agent.x, agent.y), dest, w, h) / max_grid_dist, 1.0)
            agent_block[i, 23] = 1.0 if agent.id in cycle_set else 0.0
            other_dists = [
                manhattan((agent.x, agent.y), (o.x, o.y))
                for o in state.agents
                if o.id != agent.id
            ]
            agent_block[i, 24] = min(min(other_dists) / max_grid_dist, 1.0) if other_dists else 1.0
            bay_dists = [
                manhattan((agent.x, agent.y), (b.x, b.y))
                for b in state.passing_bays
            ]
            agent_block[i, 25] = min(min(bay_dists) / max_grid_dist, 1.0) if bay_dists else 1.0

        # Idle agents available for specialist ratio
        idle_agents = [a for a in agents if a.phase == "idle" and a.assigned_request_id is None]
        n_agents = max(len(state.agents), 1)

        # B. Request block (MAX_REQUESTS * 25 = 300)
        req_block = np.zeros((MAX_REQUESTS, REQ_FEAT_DIM), dtype=np.float32)
        for r_idx, req in enumerate(slot_reqs):
            if req is None:
                continue
            station = station_by_id.get(req.station_id)
            target = target_by_id.get(req.target_id)
            req_block[r_idx, 0] = 1.0
            req_block[r_idx, 1] = min(req.priority / 5.0, 1.0)
            eff_p = req.effective_priority if req.effective_priority is not None else float(req.priority)
            req_block[r_idx, 2] = min(max(eff_p, 0.0) / 5.0, 1.0)
            age = max(0, state.current_step - req.created_step)
            req_block[r_idx, 3] = min(age / eff_max_steps, 1.0)
            if req.status in _REQ_STATUSES:
                req_block[r_idx, 4 + _REQ_STATUSES.index(req.status)] = 1.0
            if station is not None:
                req_block[r_idx, 8] = station.x / max_w
                req_block[r_idx, 9] = station.y / max_h
                st_slot = station_slot_by_id.get(station.id)
                if st_slot is not None:
                    req_block[r_idx, 15 + st_slot] = 1.0
            if target is not None:
                req_block[r_idx, 10] = target.x / max_w
                req_block[r_idx, 11] = target.y / max_h
            if station is not None and target is not None:
                st_tg_d = self.astar_distance((station.x, station.y), (target.x, target.y), w, h)
                req_block[r_idx, 12] = min(st_tg_d / max_grid_dist, 1.0)
            req_block[r_idx, 13] = 1.0 if req.assigned_agent_id is not None else 0.0
            if station is not None:
                spec_idle = sum(1 for a in idle_agents if is_role_specialist(a, req, station))
                req_block[r_idx, 14] = spec_idle / float(n_agents)
            if req.assigned_agent_id and req.assigned_agent_id in agent_slot_by_id:
                req_block[r_idx, 19 + agent_slot_by_id[req.assigned_agent_id]] = 1.0

        # C. Station block (MAX_STATIONS * 12 = 48)
        agent_by_id = {a.id: a for a in state.agents}
        released_pending = [
            r for r in state.requests if r.status == "pending" and r.created_step <= state.current_step
        ]
        station_block = np.zeros((MAX_STATIONS, STATION_FEAT_DIM), dtype=np.float32)
        for s_idx, station in enumerate(stations):
            station_block[s_idx, 0] = 1.0
            station_block[s_idx, 1] = station.x / max_w
            station_block[s_idx, 2] = station.y / max_h
            station_block[s_idx, 3] = min(station.capacity / 4.0, 1.0)
            station_block[s_idx, 4] = min(len(station.active_agent_ids) / float(max(station.capacity, 1)), 1.0)
            station_block[s_idx, 5] = 1.0 if len(station.active_agent_ids) < station.capacity else 0.0
            station_block[s_idx, 6] = min(len(station.queue_agent_ids) / float(MAX_AGENTS), 1.0)
            inbound = sum(
                1
                for a in state.agents
                if a.phase == "to_station"
                and a.assigned_request_id
                and req_by_id.get(a.assigned_request_id) is not None
                and req_by_id[a.assigned_request_id].station_id == station.id
            )
            station_block[s_idx, 7] = min(inbound / float(MAX_AGENTS), 1.0)
            station_block[s_idx, 8] = min(station.dwell_steps / 5.0, 1.0)
            max_dwell_rem = max(
                (agent_by_id[aid].dwell_remaining for aid in station.active_agent_ids if aid in agent_by_id),
                default=0,
            )
            station_block[s_idx, 9] = min(max_dwell_rem / 5.0, 1.0)
            pending_for_st = sum(1 for r in released_pending if r.station_id == station.id)
            station_block[s_idx, 10] = min(pending_for_st / float(MAX_REQUESTS), 1.0)
            station_block[s_idx, 11] = min(station.total_served / 12.0, 1.0)

        # D. Pairwise block (MAX_AGENTS * MAX_REQUESTS * 4 = 288)
        pair_block = np.zeros((MAX_AGENTS, MAX_REQUESTS, PAIR_FEAT_DIM), dtype=np.float32)
        for a_idx, agent in enumerate(agents):
            a_idle = agent.phase == "idle" and agent.assigned_request_id is None
            for r_idx, req in enumerate(slot_reqs):
                if req is None:
                    continue
                station = station_by_id.get(req.station_id)
                target = target_by_id.get(req.target_id)
                if station is None or target is None:
                    continue
                r_pending = req.status == "pending" and req.assigned_agent_id is None
                pair_block[a_idx, r_idx, 0] = 1.0 if (a_idle and r_pending) else 0.0
                pair_block[a_idx, r_idx, 1] = 1.0 if is_role_specialist(agent, req, station) else 0.0
                d_as = self.astar_distance((agent.x, agent.y), (station.x, station.y), w, h)
                d_st = self.astar_distance((station.x, station.y), (target.x, target.y), w, h)
                pair_block[a_idx, r_idx, 2] = min(d_as / max_grid_dist, 1.0)
                pair_block[a_idx, r_idx, 3] = min((d_as + d_st) / (2.0 * max_grid_dist), 1.0)

        # E. Global & Environment Context (18) — STRICTLY released requests only
        released_all = [r for r in state.requests if r.created_step <= state.current_step]
        released_completed = sum(1 for r in released_all if r.status == "completed")
        released_in_flight = sum(
            1 for r in released_all if r.status in ("assigned", "picking_up", "delivering")
        )
        max_pending_age = max(
            (max(0, state.current_step - r.created_step) for r in released_pending),
            default=0,
        )
        min_eff_prio = min(
            (
                r.effective_priority if r.effective_priority is not None else float(r.priority)
                for r in released_pending
            ),
            default=5.0,
        )

        active_agents = [a for a in state.agents if a.phase != "idle"]
        close_pairs = 0
        total_pairs = max(len(active_agents) * (len(active_agents) - 1) // 2, 1)
        for i in range(len(active_agents)):
            for j in range(i + 1, len(active_agents)):
                if manhattan((active_agents[i].x, active_agents[i].y), (active_agents[j].x, active_agents[j].y)) <= 2:
                    close_pairs += 1
        prox_congestion = min(close_pairs / float(total_pairs), 1.0) if len(active_agents) > 1 else 0.0

        agent_coords = {(a.x, a.y) for a in state.agents}
        occupied_bays = sum(1 for b in state.passing_bays if (b.x, b.y) in agent_coords)
        bay_count = len(state.passing_bays)

        global_block = np.array(
            [
                min(state.current_step / eff_max_steps, 1.0),
                max(0.0, (eff_max_steps - state.current_step) / eff_max_steps),
                min(micro_step / float(MAX_AGENTS), 1.0),
                sum(1 for a in state.agents if a.phase == "idle") / float(n_agents),
                sum(1 for a in state.agents if a.status == "waiting") / float(n_agents),
                len(state.deadlock_cycle_ids) / float(n_agents),
                min(len(state.wait_for_edges) / float(n_agents), 1.0),
                prox_congestion,
                min(len(state.hotspots) / 10.0, 1.0),
                min(bay_count / 4.0, 1.0),
                (occupied_bays / float(bay_count)) if bay_count > 0 else 0.0,
                (released_completed / float(len(released_all))) if released_all else 0.0,
                min(len(released_pending) / float(MAX_REQUESTS), 1.0),
                min(released_in_flight / float(MAX_REQUESTS), 1.0),
                min(max_pending_age / eff_max_steps, 1.0),
                min(max(min_eff_prio, 0.0) / 5.0, 1.0),
                1.0 if state.yield_action is not None else 0.0,
                1.0 if self._overflow_pending_count > 0 else 0.0,
            ],
            dtype=np.float32,
        )

        obs = np.concatenate(
            [
                agent_block.reshape(-1),
                req_block.reshape(-1),
                station_block.reshape(-1),
                pair_block.reshape(-1),
                global_block,
            ]
        )
        obs = np.nan_to_num(obs, nan=0.0, posinf=1.0, neginf=0.0)
        return np.clip(obs, 0.0, 1.0).astype(np.float32)

    def build_critic_observation(
        self,
        state: HospitalityState,
        actor_obs: Optional[np.ndarray] = None,
        micro_step: int = 0,
    ) -> np.ndarray:
        """Build the 822-dim CTDE centralized critic observation vector."""
        if actor_obs is None:
            actor_obs = self.build_actor_observation(state, micro_step=micro_step)

        w, h = state.grid_width, state.grid_height
        max_grid_dist = float(max(w + h, 1))
        eff_max_steps = float(max(self.max_steps, state.max_steps, 1))

        future_reqs = [r for r in state.requests if r.created_step > state.current_step]
        next_delta = min((r.created_step - state.current_step for r in future_reqs), default=10)

        station_by_id = {s.id: s for s in state.stations}
        target_by_id = {t.id: t for t in state.targets}
        agent_by_id = {a.id: a for a in state.agents}

        rem_work = 0.0
        for req in state.requests:
            if req.status == "completed":
                continue
            st = station_by_id.get(req.station_id)
            tg = target_by_id.get(req.target_id)
            if st is None or tg is None:
                continue
            if req.status in ("pending", "assigned"):
                rem_work += self.astar_distance((st.x, st.y), (tg.x, tg.y), w, h) + st.dwell_steps
                if req.assigned_agent_id and req.assigned_agent_id in agent_by_id:
                    ag = agent_by_id[req.assigned_agent_id]
                    rem_work += self.astar_distance((ag.x, ag.y), (st.x, st.y), w, h)
                else:
                    rem_work += max_grid_dist * 0.5
            elif req.status == "picking_up":
                ag = agent_by_id.get(req.assigned_agent_id or "")
                rem_work += (ag.dwell_remaining if ag else st.dwell_steps) + self.astar_distance(
                    (st.x, st.y), (tg.x, tg.y), w, h
                )
            elif req.status == "delivering":
                ag = agent_by_id.get(req.assigned_agent_id or "")
                if ag is not None:
                    rem_work += self.astar_distance((ag.x, ag.y), (tg.x, tg.y), w, h)

        m = state.metrics
        walkable = max(w * h - len(self._obstacle_set), 1)
        total_reqs = max(len(state.requests), 1)

        critic_extra = np.array(
            [
                min(len(future_reqs) / float(MAX_REQUESTS), 1.0),
                min(next_delta / 10.0, 1.0) if future_reqs else 1.0,
                sum(1 for r in state.requests if r.status == "completed") / float(total_reqs),
                min(rem_work / (2.0 * max_grid_dist * 8.0), 1.0),
                min(m.deadlock_incidents / 10.0, 1.0),
                (m.successful_recoveries / float(m.recovery_attempts)) if m.recovery_attempts > 0 else 1.0,
                min(m.resource_waits / 30.0, 1.0),
                min(m.collisions_prevented / 30.0, 1.0),
                min(m.avg_service_time / eff_max_steps, 1.0),
                1.0 if state.facility_type == FacilityType.HOTEL else 0.0,
                min(len(state.agents) / float(walkable), 1.0),
                min((w * h) / 200.0, 1.0),
            ],
            dtype=np.float32,
        )
        cobs = np.concatenate([actor_obs, critic_extra])
        cobs = np.nan_to_num(cobs, nan=0.0, posinf=1.0, neginf=0.0)
        return np.clip(cobs, 0.0, 1.0).astype(np.float32)
