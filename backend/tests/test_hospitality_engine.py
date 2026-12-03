from __future__ import annotations

import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.algorithms.reservation_table import ReservationTable
from app.hospitality.engine import HospitalityEngine
from app.hospitality.models import (
    CustomerRequest,
    FacilityType,
    HospitalityMetrics,
    HospitalityObstacle,
    HospitalityState,
    PassingBay,
    ResourceStation,
    ServiceAgent,
    ServiceTarget,
)
from app.hospitality.planner import detect_wait_for_cycles, find_space_time_path
from app.models.position import Position


def _make_custom_state(
    *,
    width: int = 7,
    height: int = 5,
    strategy: str = "full",
    max_steps: int = 60,
    obstacles: list[HospitalityObstacle] | None = None,
    stations: list[ResourceStation] | None = None,
    targets: list[ServiceTarget] | None = None,
    agents: list[ServiceAgent] | None = None,
    requests: list[CustomerRequest] | None = None,
    passing_bays: list[PassingBay] | None = None,
) -> HospitalityState:
    reqs = requests or []
    return HospitalityState(
        map_id="test_map",
        map_name="Test Map",
        facility_type=FacilityType.RESTAURANT,
        subtitle="Test",
        description="Test map",
        strategy=strategy,
        status="ready",
        current_step=0,
        max_steps=max_steps,
        seed=0,
        grid_width=width,
        grid_height=height,
        passing_bays=passing_bays or [],
        obstacles=obstacles or [],
        stations=stations or [],
        targets=targets or [],
        agents=agents or [],
        requests=reqs,
        metrics=HospitalityMetrics(total_requests=len(reqs)),
    )


class TestHospitalityEngine(unittest.TestCase):
    def test_multi_capacity_station_serves_agents_simultaneously(self):
        state = _make_custom_state(
            width=6,
            height=4,
            strategy="full",
            stations=[
                ResourceStation(
                    id="kitchen", code="K", name="Kitchen", kind="kitchen", x=2, y=1, capacity=2, dwell_steps=3
                )
            ],
            targets=[
                ServiceTarget(id="T1", label="Table 1", x=5, y=0),
                ServiceTarget(id="T2", label="Table 2", x=5, y=2),
            ],
            agents=[
                ServiceAgent(id="S1", name="S1", role="Server", x=1, y=1, home_x=0, home_y=1, priority=1),
                ServiceAgent(id="S2", name="S2", role="Server", x=3, y=1, home_x=4, home_y=1, priority=2),
            ],
            requests=[
                CustomerRequest(id="R1", label="Dish 1", target_id="T1", station_id="kitchen", priority=1),
                CustomerRequest(id="R2", label="Dish 2", target_id="T2", station_id="kitchen", priority=1),
            ],
        )
        engine = HospitalityEngine(state)
        max_concurrent = 0
        for _ in range(15):
            out = engine.step()
            kitchen = next(s for s in out.stations if s.id == "kitchen")
            max_concurrent = max(max_concurrent, len(kitchen.active_agent_ids))
            if out.status == "completed":
                break

        self.assertEqual(max_concurrent, 2)
        final = engine.run()
        self.assertEqual(final.status, "completed")
        self.assertEqual(final.metrics.requests_completed, 2)

    def test_reservation_time_indexing_uses_t_not_g_and_plans_wait(self):
        # Agent must wait at (0,0) for t=1 because (1,0) is reserved at t=1 by another agent,
        # even after incurring a soft penalty elsewhere.
        table = ReservationTable(grid_width=5, grid_height=3, max_time=20)
        # Block (1, 0) at t=1 and (0, 1) at t=1 so waiting at (0, 0) at t=1 is optimal.
        table.reserve_vertex(Position(x=1, y=0), 1, "other_a")
        table.reserve_vertex(Position(x=0, y=1), 1, "other_b")

        path = find_space_time_path(
            (0, 0),
            (3, 0),
            grid_width=5,
            grid_height=3,
            hard_obstacles=set(),
            soft_blocked={(1, 1)},  # Soft penalty must NOT distort t lookup
            reservation_table=table,
            start_step=0,
            agent_id="tester",
            allow_wait=True,
        )
        self.assertIsNotNone(path)
        assert path is not None
        self.assertEqual(path[0], (0, 0))
        self.assertEqual(path[1], (0, 0))  # Planned WAIT at t=1
        self.assertEqual(path[-1], (3, 0))

        # Verify soft penalty at step 0 doesn't skip reservation at t=2 (would break if using g instead of t).
        table2 = ReservationTable(grid_width=4, grid_height=3, max_time=20)
        # Put soft-blocked cell at (1,0) and reserve (2,0) at t=2; agent should still respect t=2!
        table2.reserve_vertex(Position(x=2, y=0), 2, "blocker")
        path2 = find_space_time_path(
            (0, 0),
            (3, 0),
            grid_width=4,
            grid_height=3,
            hard_obstacles={(0, 1), (1, 1), (2, 1), (3, 1)},
            soft_blocked={(1, 0)},
            reservation_table=table2,
            start_step=0,
            agent_id="tester",
            allow_wait=True,
        )
        self.assertIsNotNone(path2)
        assert path2 is not None
        # Must NOT be at (2, 0) at index t=2.
        self.assertNotEqual(path2[2], (2, 0))

    def test_role_aware_allocation_prefers_specialist_with_generalist_fallback(self):
        state = _make_custom_state(
            width=8,
            height=4,
            stations=[
                ResourceStation(id="linen", code="L", name="Linen", kind="linen", x=1, y=1, capacity=1, dwell_steps=1),
                ResourceStation(id="front_desk", code="F", name="Desk", kind="desk", x=6, y=1, capacity=1, dwell_steps=1),
            ],
            targets=[
                ServiceTarget(id="R101", label="Room 101", kind="room", x=1, y=3),
                ServiceTarget(id="R102", label="Room 102", kind="room", x=6, y=3),
            ],
            agents=[
                # Housekeeping is closer to front_desk, Concierge is closer to linen,
                # yet specialists must be matched to their matching station/request!
                ServiceAgent(id="H_KEEP", name="HK", role="Housekeeping", x=6, y=0, home_x=6, home_y=0, priority=1),
                ServiceAgent(id="H_CONC", name="Conc", role="Concierge", x=1, y=0, home_x=1, home_y=0, priority=1),
            ],
            requests=[
                CustomerRequest(
                    id="REQ-HK", label="Towels", request_type="Housekeeping", target_id="R101", station_id="linen", priority=1
                ),
                CustomerRequest(
                    id="REQ-CC", label="Keycard", request_type="Concierge", target_id="R102", station_id="front_desk", priority=1
                ),
            ],
        )
        engine = HospitalityEngine(state)
        engine.step()
        req_hk = next(r for r in engine.state.requests if r.id == "REQ-HK")
        req_cc = next(r for r in engine.state.requests if r.id == "REQ-CC")
        self.assertEqual(req_hk.assigned_agent_id, "H_KEEP")
        self.assertEqual(req_cc.assigned_agent_id, "H_CONC")

        # Fallback test: only Housekeeping is idle, yet a Concierge request arrives.
        fallback_state = _make_custom_state(
            width=5,
            height=4,
            stations=[ResourceStation(id="front_desk", code="F", name="Desk", kind="desk", x=1, y=1)],
            targets=[ServiceTarget(id="R201", label="Suite 201", kind="room", x=4, y=1)],
            agents=[ServiceAgent(id="H_KEEP", name="HK", role="Housekeeping", x=0, y=1, home_x=0, home_y=1)],
            requests=[
                CustomerRequest(
                    id="REQ-FB", label="Keycard", request_type="Concierge", target_id="R201", station_id="front_desk", priority=1
                )
            ],
        )
        fb_engine = HospitalityEngine(fallback_state)
        out = fb_engine.run()
        self.assertEqual(out.status, "completed")
        self.assertEqual(out.requests[0].assigned_agent_id, "H_KEEP")

    def test_priority_aging_prevents_p3_starvation(self):
        state = _make_custom_state(
            width=6,
            height=4,
            stations=[ResourceStation(id="kitchen", code="K", name="Kitchen", kind="kitchen", x=1, y=1, dwell_steps=1)],
            targets=[ServiceTarget(id="T1", label="Table 1", x=4, y=1)],
            agents=[ServiceAgent(id="S1", name="S1", role="Server", x=0, y=1, home_x=0, home_y=1, priority=1)],
            requests=[
                CustomerRequest(
                    id="REQ-OLD-P3",
                    label="Old Bussing",
                    request_type="Food Delivery",
                    target_id="T1",
                    station_id="kitchen",
                    priority=3,
                    created_step=0,
                )
            ],
        )
        engine = HospitalityEngine(state)
        # Advance clock past aging threshold while agent is initially busy on a P1 task,
        # then inject new P1 requests and ensure REQ-OLD-P3 overtakes new P1 requests.
        engine.state.current_step = 15
        engine.inject_request(target_id="T1", station_id="kitchen", priority=1, label="Fresh VIP")
        engine.allocate_requests()

        old_req = next(r for r in engine.state.requests if r.id == "REQ-OLD-P3")
        self.assertEqual(old_req.assigned_agent_id, "S1")
        self.assertLess(old_req.effective_priority or 99.0, 1.0)

    def test_request_lifecycle_transitions_and_dynamic_injection(self):
        state = _make_custom_state(
            width=6,
            height=3,
            stations=[ResourceStation(id="bar", code="B", name="Bar", kind="bar", x=2, y=1, dwell_steps=2)],
            targets=[ServiceTarget(id="T1", label="Table 1", x=5, y=1)],
            agents=[ServiceAgent(id="S1", name="S1", role="Server", x=0, y=1, home_x=0, home_y=1)],
            requests=[
                CustomerRequest(id="R1", label="Latte", request_type="Drink Service", target_id="T1", station_id="bar")
            ],
        )
        engine = HospitalityEngine(state)
        seen_agent_phases: list[str] = []
        seen_req_statuses: list[str] = []
        for _ in range(15):
            st = engine.step()
            seen_agent_phases.append(st.agents[0].phase)
            seen_req_statuses.append(st.requests[0].status)
            if st.status == "completed":
                break

        self.assertIn("to_station", seen_agent_phases)
        self.assertIn("at_station", seen_agent_phases)
        self.assertIn("to_target", seen_agent_phases)
        self.assertEqual(engine.state.agents[0].phase, "idle")
        self.assertEqual(seen_req_statuses[-1], "completed")
        self.assertIn("picking_up", seen_req_statuses)
        self.assertIn("delivering", seen_req_statuses)

        injected = engine.inject_request(target_id="T1", station_id="bar", priority=1, label="Late Tea")
        self.assertEqual(injected.status, "pending")
        self.assertEqual(engine.state.status, "ready")
        done = engine.run()
        self.assertEqual(done.status, "completed")
        self.assertEqual(done.metrics.requests_completed, 2)

    def test_shared_destination_deadlock_detection_and_two_step_recovery(self):
        # Direct unit check on shared-destination cycle detection
        positions = {"A": (0, 1), "B": (2, 1)}
        proposals = {"A": (1, 1), "B": (1, 1)}
        cycles, _ = detect_wait_for_cycles(
            positions,
            proposals,
            include_shared_destinations=True,
            shared_destination_contenders={"A", "B"},
        )
        self.assertEqual(cycles, ["A", "B"])

        # 2-step chain yield fallback:
        # Narrow horizontal corridor y=1 with obstacles above and below.
        # S1 (x=2,y=1) & S2 (x=3,y=1) face head-on; S2 has no free adjacent cell because
        # idle S3 sits at (4,1), while (4,0) is free as S3's 2nd-hop escape cell!
        obstacles = [
            HospitalityObstacle(id=f"top_{x}", x=x, y=0) for x in range(6) if x != 4
        ] + [
            HospitalityObstacle(id=f"bot_{x}", x=x, y=2) for x in range(6)
        ]
        state = _make_custom_state(
            width=6,
            height=3,
            strategy="deadlock",
            max_steps=30,
            obstacles=obstacles,
            stations=[
                ResourceStation(id="k1", code="K", name="K", kind="kitchen", x=0, y=1, dwell_steps=1),
                ResourceStation(id="b1", code="B", name="B", kind="bar", x=5, y=1, dwell_steps=1),
            ],
            targets=[
                ServiceTarget(id="T1", label="T1", x=0, y=1),
                ServiceTarget(id="T2", label="T2", x=5, y=1),
            ],
            agents=[
                ServiceAgent(
                    id="S1", name="S1", role="Server", x=2, y=1, home_x=1, home_y=1, priority=1,
                    phase="to_target", status="delivering", assigned_request_id="R1", carrying_label="Dish"
                ),
                ServiceAgent(
                    id="S2", name="S2", role="Server", x=3, y=1, home_x=3, home_y=1, priority=2,
                    phase="to_station", status="moving", assigned_request_id="R2"
                ),
                ServiceAgent(
                    id="S3", name="S3", role="Server", x=4, y=1, home_x=4, home_y=1, priority=3,
                    phase="to_station", status="moving", assigned_request_id="R3"
                ),
            ],
            requests=[
                CustomerRequest(id="R1", label="Dish", target_id="T2", station_id="k1", status="delivering", assigned_agent_id="S1"),
                CustomerRequest(id="R2", label="Drink", target_id="T2", station_id="k1", status="assigned", assigned_agent_id="S2"),
                CustomerRequest(id="R3", label="Order", target_id="T2", station_id="k1", status="assigned", assigned_agent_id="S3"),
            ],
        )
        engine = HospitalityEngine(state)
        out = engine.step()
        self.assertGreaterEqual(out.metrics.deadlocks_detected, 1)
        self.assertEqual(out.metrics.successful_recoveries, 1)

    def test_failed_recovery_is_not_recounted_every_frame(self):
        # Completely sealed 1-wide corridor (no passing bay, no escape anywhere)
        obstacles = [
            HospitalityObstacle(id=f"w0_{x}", x=x, y=0) for x in range(4)
        ] + [
            HospitalityObstacle(id=f"w2_{x}", x=x, y=2) for x in range(4)
        ]
        state = _make_custom_state(
            width=4,
            height=3,
            strategy="deadlock",
            max_steps=10,
            obstacles=obstacles,
            stations=[
                ResourceStation(id="k", code="K", name="K", kind="kitchen", x=0, y=1),
                ResourceStation(id="b", code="B", name="B", kind="bar", x=3, y=1),
            ],
            targets=[
                ServiceTarget(id="T1", label="T1", x=0, y=1),
                ServiceTarget(id="T2", label="T2", x=3, y=1),
            ],
            agents=[
                ServiceAgent(
                    id="S1", name="S1", role="Server", x=1, y=1, home_x=0, home_y=1, priority=1,
                    phase="to_target", status="delivering", assigned_request_id="R1", carrying_label="Food"
                ),
                ServiceAgent(
                    id="S2", name="S2", role="Server", x=2, y=1, home_x=3, home_y=1, priority=2,
                    phase="to_target", status="delivering", assigned_request_id="R2", carrying_label="Drink"
                ),
            ],
            requests=[
                CustomerRequest(
                    id="R1", label="Food", target_id="T2", station_id="k", priority=1,
                    status="delivering", assigned_agent_id="S1"
                ),
                CustomerRequest(
                    id="R2", label="Drink", target_id="T1", station_id="b", priority=1,
                    status="delivering", assigned_agent_id="S2"
                ),
            ],
        )
        engine = HospitalityEngine(state)
        out = engine.run()
        self.assertEqual(out.status, "max_steps_reached")
        self.assertEqual(out.metrics.deadlocks_detected, 1)
        self.assertEqual(out.metrics.recovery_attempts, 1)
        self.assertEqual(out.metrics.successful_recoveries, 0)


if __name__ == "__main__":
    unittest.main()
