from __future__ import annotations

import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.hospitality.engine import HospitalityEngine
from app.hospitality.models import HospitalityStrategy
from app.hospitality.scenario_loader import build_hospitality_state, load_hospitality_scenarios


class TestHospitalityStrategies(unittest.TestCase):
    def test_full_and_deadlock_complete_all_five_maps(self):
        map_ids = list(load_hospitality_scenarios().keys())
        self.assertEqual(len(map_ids), 5)

        for map_id in map_ids:
            for strategy in (HospitalityStrategy.FULL, HospitalityStrategy.DEADLOCK):
                state = build_hospitality_state(map_id, strategy=strategy, max_steps=120)
                out = HospitalityEngine(state).run()
                self.assertEqual(out.status, "completed", f"{map_id} failed under {strategy.value}")
                self.assertEqual(out.metrics.requests_completed, out.metrics.total_requests)
                self.assertEqual(out.metrics.completion_rate, 100)

    def test_reservation_does_not_stall_behind_idle_agents(self):
        for map_id in ("busy_dining_hall", "kitchen_rush_hour", "grand_hotel_atrium"):
            state = build_hospitality_state(map_id, strategy=HospitalityStrategy.RESERVATION, max_steps=120)
            out = HospitalityEngine(state).run()
            self.assertEqual(out.status, "completed", f"{map_id} stalled under reservation")
            self.assertEqual(out.metrics.requests_completed, out.metrics.total_requests)

    def test_priority_terminates_cleanly_as_deadlocked_on_corridor_and_multi_agent_maps(self):
        for map_id in ("bistro_narrow_aisle", "hotel_corridor_crossing", "busy_dining_hall", "kitchen_rush_hour"):
            state = build_hospitality_state(map_id, strategy=HospitalityStrategy.PRIORITY, max_steps=120)
            out = HospitalityEngine(state).run()
            self.assertEqual(out.status, "deadlocked", f"{map_id} should terminate as deadlocked under priority")
            self.assertGreaterEqual(out.metrics.deadlocks_detected, 1)
            self.assertEqual(out.metrics.successful_recoveries, 0)
            self.assertLess(out.current_step, 120)

    def test_deadlock_strategy_uses_passing_bay_and_scaled_cooldown(self):
        # On hotel_corridor_crossing, agents meet right beside the passing bay (5,2).
        state = build_hospitality_state("hotel_corridor_crossing", strategy=HospitalityStrategy.DEADLOCK, max_steps=120)
        engine = HospitalityEngine(state)
        used_passing_bay = False
        for _ in range(120):
            stepped = engine.step()
            if stepped.yield_action and stepped.yield_action.used_passing_bay:
                used_passing_bay = True
            if stepped.status in ("completed", "deadlocked", "max_steps_reached"):
                break
        self.assertEqual(engine.state.status, "completed")
        self.assertGreaterEqual(engine.state.metrics.deadlocks_detected, 1)
        self.assertGreaterEqual(engine.state.metrics.successful_recoveries, 1)
        self.assertTrue(used_passing_bay, "hotel_corridor_crossing should utilize a passing bay during recovery")

        # On bistro_narrow_aisle, verify recovery also resolves head-on deadlocks cleanly.
        bistro_out = HospitalityEngine(
            build_hospitality_state("bistro_narrow_aisle", strategy=HospitalityStrategy.DEADLOCK, max_steps=120)
        ).run()
        self.assertEqual(bistro_out.status, "completed")
        self.assertGreaterEqual(bistro_out.metrics.deadlocks_detected, 1)
        self.assertEqual(bistro_out.metrics.successful_recoveries, bistro_out.metrics.recovery_attempts)

    def test_deterministic_execution_for_identical_inputs(self):
        for strategy in HospitalityStrategy:
            first = HospitalityEngine(
                build_hospitality_state("kitchen_rush_hour", strategy=strategy, max_steps=120, seed=42)
            ).run()
            second = HospitalityEngine(
                build_hospitality_state("kitchen_rush_hour", strategy=strategy, max_steps=120, seed=42)
            ).run()
            self.assertEqual(first.status, second.status)
            self.assertEqual(first.current_step, second.current_step)
            self.assertEqual(
                first.metrics.model_dump(exclude={"execution_time"}),
                second.metrics.model_dump(exclude={"execution_time"}),
            )
            self.assertEqual(
                [(a.id, a.x, a.y, a.steps_moved) for a in first.agents],
                [(a.id, a.x, a.y, a.steps_moved) for a in second.agents],
            )


if __name__ == "__main__":
    unittest.main()
