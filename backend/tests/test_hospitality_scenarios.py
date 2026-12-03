from __future__ import annotations

import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.hospitality.models import FacilityType
from app.hospitality.planner import find_space_time_path
from app.hospitality.scenario_loader import (
    build_hospitality_state,
    get_hospitality_scenario,
    list_hospitality_summaries,
    load_hospitality_scenarios,
)


class TestHospitalityScenarios(unittest.TestCase):
    def test_loads_five_predefined_restaurant_and_hotel_scenarios_from_yaml(self):
        raw = load_hospitality_scenarios()
        self.assertEqual(
            set(raw.keys()),
            {
                "bistro_narrow_aisle",
                "busy_dining_hall",
                "kitchen_rush_hour",
                "hotel_corridor_crossing",
                "grand_hotel_atrium",
            },
        )
        summaries = list_hospitality_summaries()
        self.assertEqual(len(summaries), 5)
        self.assertEqual(sum(1 for s in summaries if s.facility_type == FacilityType.RESTAURANT), 3)
        self.assertEqual(sum(1 for s in summaries if s.facility_type == FacilityType.HOTEL), 2)

    def test_all_scenarios_validate_and_have_reachable_stations_and_targets(self):
        for summary in list_hospitality_summaries():
            state = build_hospitality_state(summary.id)
            self.assertGreater(len(state.passing_bays), 0, f"{summary.id} should define passing_bays")
            obstacles = {(o.x, o.y) for o in state.obstacles}
            anchor = (state.agents[0].x, state.agents[0].y)
            self.assertNotIn(anchor, obstacles)

            for station in state.stations:
                self.assertNotIn((station.x, station.y), obstacles)
                path = find_space_time_path(
                    anchor,
                    (station.x, station.y),
                    state.grid_width,
                    state.grid_height,
                    obstacles,
                    allow_wait=False,
                )
                self.assertIsNotNone(path, f"{summary.id} station {station.id} unreachable")

            for target in state.targets:
                self.assertNotIn((target.x, target.y), obstacles)
                path = find_space_time_path(
                    anchor,
                    (target.x, target.y),
                    state.grid_width,
                    state.grid_height,
                    obstacles,
                    allow_wait=False,
                )
                self.assertIsNotNone(path, f"{summary.id} target {target.id} unreachable")

    def test_unknown_scenario_raises_key_error(self):
        with self.assertRaises(KeyError):
            get_hospitality_scenario("nonexistent_map")


if __name__ == "__main__":
    unittest.main()
