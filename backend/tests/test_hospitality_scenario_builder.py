"""CRUD, validation and integration tests for Hospitality custom scenarios."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.api import main as api_main
from app.hospitality import scenario_loader


def scenario_payload() -> dict:
    return {
        "name": "Builder Test Map",
        "facility_type": "restaurant",
        "grid_width": 6,
        "grid_height": 6,
        "subtitle": "Builder test",
        "description": "A small valid custom map.",
        "passing_bays": [{"x": 3, "y": 2, "label": "BAY"}],
        "obstacles": [{"id": "wall_1", "x": 0, "y": 0, "kind": "wall"}],
        "stations": [{"id": "kitchen", "code": "K", "name": "Kitchen", "kind": "kitchen", "x": 2, "y": 2, "capacity": 1, "dwell_steps": 1}],
        "targets": [{"id": "T1", "label": "Table 1", "kind": "table", "x": 4, "y": 4}],
        "agents": [{"id": "S1", "name": "Server 1", "role": "Server", "x": 1, "y": 1, "home_x": 1, "home_y": 1, "priority": 1}],
        "initial_requests": [{"id": "REQ-1", "label": "Order", "request_type": "Food Delivery", "target_id": "T1", "station_id": "kitchen", "priority": 2, "created_step": 0}],
    }


def test_custom_scenario_crud_and_simulation_integration(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(scenario_loader, "_CUSTOM_CONFIG_PATH", tmp_path / "hospitality_custom.json")
    client = TestClient(api_main.app)
    payload = scenario_payload()
    created = client.post("/api/hospitality/custom-scenarios", json={"name": "builder_test", "scenario": payload})
    assert created.status_code == 200
    assert client.get("/api/hospitality/custom-scenarios").json()["scenarios"][0]["id"] == "builder_test"
    assert client.post("/api/hospitality/custom-scenarios", json={"name": "builder_test", "scenario": payload}).status_code == 409
    duplicate = client.post("/api/hospitality/custom-scenarios/builder_test/duplicate", json={"name": "builder_copy"})
    assert duplicate.status_code == 200
    loaded = client.post("/api/hospitality/scenario/load/builder_test", json={"strategy": "full", "max_steps": 60})
    assert loaded.status_code == 200
    assert loaded.json()["map_id"] == "builder_test"
    assert set(client.get("/api/hospitality/experiments/options").json()["scenarios"][-2:]) == {"builder_test", "builder_copy"}
    updated = {**payload, "description": "Updated"}
    assert client.put("/api/hospitality/custom-scenarios/builder_test", json=updated).status_code == 200
    assert client.get("/api/hospitality/custom-scenarios/builder_test").json()["description"] == "Updated"
    assert client.delete("/api/hospitality/custom-scenarios/builder_copy").status_code == 200
    assert client.delete("/api/hospitality/custom-scenarios/builder_test").status_code == 200


def test_invalid_custom_scenario_is_rejected(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(scenario_loader, "_CUSTOM_CONFIG_PATH", tmp_path / "hospitality_custom.json")
    client = TestClient(api_main.app)
    payload = scenario_payload()
    payload["initial_requests"][0]["station_id"] = "missing"
    response = client.post("/api/hospitality/custom-scenarios", json={"name": "invalid_map", "scenario": payload})
    assert response.status_code == 400
    assert "unknown station" in response.json()["detail"]


def test_canonical_scenarios_remain_present(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(scenario_loader, "_CUSTOM_CONFIG_PATH", tmp_path / "hospitality_custom.json")
    client = TestClient(api_main.app)
    ids = {item["id"] for item in client.get("/api/hospitality/scenarios").json()["scenarios"]}
    assert ids == {"bistro_narrow_aisle", "busy_dining_hall", "kitchen_rush_hour", "hotel_corridor_crossing", "grand_hotel_atrium"}
