"""Two-phase Hospitality RL reward calculator with anti-double-counting guards."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Optional

from app.hospitality.engine import is_role_specialist
from app.hospitality.models import (
    CustomerRequest,
    HospitalityState,
    ResourceStation,
    ServiceAgent,
    ServiceTarget,
)
from app.hospitality.planner import manhattan
from app.hospitality.rl.observations import HospitalityObservationBuilder


@dataclass
class RewardWeights:
    """Configurable reward weights for Hospitality RL (initial baseline values)."""

    # Dispatch shaping (per assignment micro-step)
    specialist_bonus: float = 0.30
    generalist_penalty: float = -0.10
    urgency_priority_weight: float = 0.25
    urgency_age_weight: float = 0.15
    efficiency_weight: float = 0.25
    station_overload_penalty: float = -0.25
    invalid_action_penalty: float = -0.50

    # Simulation step outcomes
    step_penalty: float = -0.04
    progress_weight: float = 0.10
    pickup_bonus: float = 1.50
    complete_base_bonus: float = 5.00
    complete_priority_bonus: float = 1.50
    team_complete_bonus: float = 10.0
    team_speed_bonus: float = 0.05
    wait_penalty: float = -0.08
    queue_penalty: float = -0.12
    congestion_penalty: float = -0.10
    deadlock_incident_penalty: float = -1.00
    deadlock_step_penalty: float = -0.35
    recovery_bonus: float = 0.40
    starvation_penalty_per_req: float = -0.05
    starvation_cap: float = -0.50
    starvation_age_threshold: int = 12
    excess_idle_move_penalty: float = -0.02
    fairness_terminal_bonus: float = 1.50
    reward_scale: float = 1.0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class PreStepSnapshot:
    """State snapshot captured right before ``HospitalityEngine.step()``."""

    current_step: int
    astar_to_dest: dict[str, int]
    positions: dict[str, tuple[int, int]]
    deadlock_incidents: int
    successful_recoveries: int


class HospitalityRewardCalculator:
    """Computes dispatch-phase and step-outcome rewards without double-counting milestones."""

    def __init__(self, weights: Optional[RewardWeights] = None) -> None:
        self.weights = weights or RewardWeights()
        self._picked_up_given: set[str] = set()
        self._completed_given: set[str] = set()
        self._team_bonus_given: bool = False
        self._fairness_given: bool = False
        self._agent_deliveries: dict[str, int] = {}
        self.episode_components: dict[str, float] = {}

    def reset(self, state: HospitalityState) -> None:
        self._picked_up_given = {
            r.id for r in state.requests if r.status in ("delivering", "completed")
        }
        self._completed_given = {
            r.id for r in state.requests if r.status == "completed"
        }
        self._team_bonus_given = bool(state.requests) and all(
            r.status == "completed" for r in state.requests
        )
        self._fairness_given = False
        self._agent_deliveries = {a.id: 0 for a in state.agents}
        self.episode_components = {}

    def _accumulate(self, components: dict[str, float]) -> float:
        total = 0.0
        for key, val in components.items():
            self.episode_components[key] = self.episode_components.get(key, 0.0) + val
            total += val
        return float(total * self.weights.reward_scale)

    def compute_invalid_reward(self) -> tuple[float, dict[str, float]]:
        comps = {"r_invalid": self.weights.invalid_action_penalty}
        return self._accumulate(comps), comps

    def compute_dispatch_reward(
        self,
        state: HospitalityState,
        agent: ServiceAgent,
        req: CustomerRequest,
        station: ResourceStation,
        target: ServiceTarget,
        obs_builder: HospitalityObservationBuilder,
    ) -> tuple[float, dict[str, float]]:
        """Compute immediate shaping for assigning ``agent`` to ``req``."""
        w = self.weights
        grid_w, grid_h = state.grid_width, state.grid_height
        max_trip = float(max(2 * (grid_w + grid_h), 1))

        spec = is_role_specialist(agent, req, station)
        r_spec = w.specialist_bonus if spec else w.generalist_penalty

        eff_p = req.effective_priority if req.effective_priority is not None else float(req.priority)
        age = max(0, state.current_step - req.created_step)
        r_urg = w.urgency_priority_weight * (1.0 - min(max(eff_p, 0.0) / 3.0, 1.0)) + (
            w.urgency_age_weight * min(age / 12.0, 1.0)
        )

        d_as = obs_builder.astar_distance((agent.x, agent.y), (station.x, station.y), grid_w, grid_h)
        d_st = obs_builder.astar_distance((station.x, station.y), (target.x, target.y), grid_w, grid_h)
        trip_norm = min((d_as + d_st) / max_trip, 1.0)
        r_eff = w.efficiency_weight * (1.0 - trip_norm)

        req_by_id = {r.id: r for r in state.requests}
        inbound_after = sum(
            1
            for a in state.agents
            if a.phase == "to_station"
            and a.assigned_request_id
            and req_by_id.get(a.assigned_request_id) is not None
            and req_by_id[a.assigned_request_id].station_id == station.id
        )
        load_after = len(station.active_agent_ids) + inbound_after
        overload = max(0, load_after - station.capacity)
        r_load = w.station_overload_penalty * float(overload)

        comps = {
            "r_specialist": float(r_spec),
            "r_urgency": float(r_urg),
            "r_efficiency": float(r_eff),
            "r_station_load": float(r_load),
        }
        return self._accumulate(comps), comps

    def capture_pre_step(
        self,
        state: HospitalityState,
        obs_builder: HospitalityObservationBuilder,
    ) -> PreStepSnapshot:
        req_by_id = {r.id: r for r in state.requests}
        station_by_id = {s.id: s for s in state.stations}
        target_by_id = {t.id: t for t in state.targets}
        w, h = state.grid_width, state.grid_height

        astar_to_dest: dict[str, int] = {}
        for agent in state.agents:
            if agent.phase == "to_station" and agent.assigned_request_id:
                req = req_by_id.get(agent.assigned_request_id)
                st = station_by_id.get(req.station_id) if req else None
                if st is not None:
                    astar_to_dest[agent.id] = obs_builder.astar_distance(
                        (agent.x, agent.y), (st.x, st.y), w, h
                    )
            elif agent.phase == "to_target" and agent.assigned_request_id:
                req = req_by_id.get(agent.assigned_request_id)
                tg = target_by_id.get(req.target_id) if req else None
                if tg is not None:
                    astar_to_dest[agent.id] = obs_builder.astar_distance(
                        (agent.x, agent.y), (tg.x, tg.y), w, h
                    )

        return PreStepSnapshot(
            current_step=state.current_step,
            astar_to_dest=astar_to_dest,
            positions={a.id: (a.x, a.y) for a in state.agents},
            deadlock_incidents=state.metrics.deadlock_incidents,
            successful_recoveries=state.metrics.successful_recoveries,
        )

    def compute_step_reward(
        self,
        pre: PreStepSnapshot,
        post: HospitalityState,
        obs_builder: HospitalityObservationBuilder,
    ) -> tuple[float, dict[str, float]]:
        """Compute simulation outcome rewards for one ``HospitalityEngine.step()``."""
        w = self.weights
        n_agents = max(len(post.agents), 1)
        req_by_id = {r.id: r for r in post.requests}
        station_by_id = {s.id: s for s in post.stations}
        target_by_id = {t.id: t for t in post.targets}

        # 1. Progress on active legs (to_station or to_target; zeroed when phase changed on pickup/complete)
        progress_delta = 0.0
        for agent in post.agents:
            if agent.id not in pre.astar_to_dest:
                continue
            pre_d = pre.astar_to_dest[agent.id]
            if agent.phase == "to_station" and agent.assigned_request_id:
                req = req_by_id.get(agent.assigned_request_id)
                st = station_by_id.get(req.station_id) if req else None
                if st is not None:
                    post_d = obs_builder.astar_distance(
                        (agent.x, agent.y), (st.x, st.y), post.grid_width, post.grid_height
                    )
                    progress_delta += float(pre_d - post_d)
            elif agent.phase == "to_target" and agent.assigned_request_id:
                req = req_by_id.get(agent.assigned_request_id)
                tg = target_by_id.get(req.target_id) if req else None
                if tg is not None:
                    post_d = obs_builder.astar_distance(
                        (agent.x, agent.y), (tg.x, tg.y), post.grid_width, post.grid_height
                    )
                    progress_delta += float(pre_d - post_d)
        r_progress = w.progress_weight * (progress_delta / float(n_agents))

        # 2. One-time pickup & completion milestones
        r_pickup = 0.0
        r_complete = 0.0
        for req in post.requests:
            if req.status in ("delivering", "completed") and req.id not in self._picked_up_given:
                self._picked_up_given.add(req.id)
                r_pickup += w.pickup_bonus
            if req.status == "completed" and req.id not in self._completed_given:
                self._completed_given.add(req.id)
                prio_boost = max(0, 4 - min(req.priority, 3))
                r_complete += w.complete_base_bonus + w.complete_priority_bonus * float(prio_boost)
                if req.assigned_agent_id:
                    self._agent_deliveries[req.assigned_agent_id] = (
                        self._agent_deliveries.get(req.assigned_agent_id, 0) + 1
                    )

        # 3. Team completion + terminal fairness
        all_completed = bool(post.requests) and all(r.status == "completed" for r in post.requests)
        r_team_done = 0.0
        if all_completed and not self._team_bonus_given:
            self._team_bonus_given = True
            rem_steps = max(0, post.max_steps - post.current_step)
            r_team_done = w.team_complete_bonus + w.team_speed_bonus * float(rem_steps)

        r_fairness = 0.0
        if all_completed and not self._fairness_given and len(post.agents) > 1:
            self._fairness_given = True
            counts = [float(self._agent_deliveries.get(a.id, 0)) for a in post.agents]
            mean_c = sum(counts) / float(len(counts))
            if mean_c > 0.0:
                var_c = sum((c - mean_c) ** 2 for c in counts) / float(len(counts))
                std_c = var_c ** 0.5
                r_fairness = w.fairness_terminal_bonus * max(0.0, 1.0 - min(std_c / max(mean_c, 1.0), 1.0))

        # 4. Waiting, station queuing, congestion, excess idle movement
        waiting_count = sum(1 for a in post.agents if a.phase != "idle" and a.status == "waiting")
        r_wait = w.wait_penalty * (waiting_count / float(n_agents))

        queued_count = sum(len(s.queue_agent_ids) for s in post.stations)
        r_queue = w.queue_penalty * (queued_count / float(n_agents))

        active_agents = [a for a in post.agents if a.phase != "idle"]
        close_pairs = 0
        total_pairs = max(len(active_agents) * (len(active_agents) - 1) // 2, 1)
        for i in range(len(active_agents)):
            for j in range(i + 1, len(active_agents)):
                if manhattan((active_agents[i].x, active_agents[i].y), (active_agents[j].x, active_agents[j].y)) <= 2:
                    close_pairs += 1
        prox_cong = min(close_pairs / float(total_pairs), 1.0) if len(active_agents) > 1 else 0.0
        r_cong = w.congestion_penalty * prox_cong

        idle_moved = sum(
            1
            for a in post.agents
            if a.phase == "idle"
            and (a.x, a.y) != pre.positions.get(a.id, (a.x, a.y))
            and (a.x, a.y) != (a.home_x, a.home_y)
        )
        r_excess = w.excess_idle_move_penalty * (idle_moved / float(n_agents))

        # 5. Deadlock incidents, persistent cycle steps, recovery
        d_incidents = max(0, post.metrics.deadlock_incidents - pre.deadlock_incidents)
        d_recoveries = max(0, post.metrics.successful_recoveries - pre.successful_recoveries)
        r_dl_inc = w.deadlock_incident_penalty * float(d_incidents)
        r_dl_step = w.deadlock_step_penalty * (len(post.deadlock_cycle_ids) / float(n_agents))
        r_recovery = w.recovery_bonus * float(d_recoveries)

        # 6. Request starvation for aged released pending requests
        starv_raw = 0.0
        for req in post.requests:
            if req.status == "pending" and req.created_step <= post.current_step:
                age = post.current_step - req.created_step
                if age > w.starvation_age_threshold:
                    starv_raw += w.starvation_penalty_per_req * (
                        (age - w.starvation_age_threshold) / float(max(w.starvation_age_threshold, 1))
                    )
        r_starv = max(w.starvation_cap, starv_raw)

        comps = {
            "r_step": float(w.step_penalty),
            "r_progress": float(r_progress),
            "r_pickup": float(r_pickup),
            "r_complete": float(r_complete),
            "r_team_done": float(r_team_done),
            "r_fairness": float(r_fairness),
            "r_wait": float(r_wait),
            "r_queue": float(r_queue),
            "r_congestion": float(r_cong),
            "r_excess_move": float(r_excess),
            "r_deadlock_incident": float(r_dl_inc),
            "r_deadlock_step": float(r_dl_step),
            "r_recovery": float(r_recovery),
            "r_starvation": float(r_starv),
        }
        return self._accumulate(comps), comps
