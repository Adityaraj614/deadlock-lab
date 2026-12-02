import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, r"C:\Users\kumar\OneDrive\Desktop\NVIDIA\deadlock-lab\backend")

from app.api import main as api_main
from app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(api_main, "_CUSTOM_SCENARIOS_PATH", tmp_path / "custom.json")
    api_main._SESSION.engine = None
    api_main._SESSION.initial_state = None
    return TestClient(app)


@pytest.fixture
def scenario():
    return {
        "grid_width": 6,
        "grid_height": 6,
        "obstacles": [{"id": "wall_1", "position": {"x": 2, "y": 2}, "is_dynamic": False}],
        "agents": [{
            "id": "robot_1",
            "position": {"x": 0, "y": 0},
            "goal": {"x": 4, "y": 4},
            "priority": 1,
            "speed": 1.0,
        }],
        "goals": [{
            "id": "goal_robot_1",
            "position": {"x": 4, "y": 4},
            "assigned_agent_id": "robot_1",
            "is_completed": False,
        }],
    }


def test_custom_scenario_crud_and_persistence(client, scenario, tmp_path):
    created = client.post("/api/custom-scenarios", json={"name": "audit_case", "scenario": scenario})
    assert created.status_code == 200
    assert client.get("/api/custom-scenarios").json() == {"scenarios": ["audit_case"]}
    saved = client.get("/api/custom-scenarios/audit_case").json()
    assert saved["grid_width"] == scenario["grid_width"]
    assert saved["agents"][0]["id"] == "robot_1"
    assert saved["agents"][0]["goal"] == scenario["agents"][0]["goal"]
    assert saved["goals"] == scenario["goals"]

    updated = {**scenario, "grid_width": 7, "grid_height": 7}
    assert client.put("/api/custom-scenarios/audit_case", json=updated).status_code == 200
    assert client.get("/api/custom-scenarios/audit_case").json()["grid_width"] == 7

    storage = api_main._CUSTOM_SCENARIOS_PATH
    api_main._CUSTOM_SCENARIOS_PATH = storage
    assert api_main._load_custom_scenarios()["audit_case"]["grid_height"] == 7
    assert client.delete("/api/custom-scenarios/audit_case").status_code == 200
    assert client.get("/api/custom-scenarios/audit_case").status_code == 404


def test_custom_scenario_validation_and_protection(client, scenario):
    assert client.post("/api/custom-scenarios", json={"name": "bad", "scenario": {}}).status_code == 400
    assert client.post("/api/custom-scenarios", json={"name": "simple_warehouse", "scenario": scenario}).status_code == 409
    assert client.post("/api/custom-scenarios", json={"name": "audit_case", "scenario": scenario}).status_code == 200
    assert client.post("/api/custom-scenarios", json={"name": "audit_case", "scenario": scenario}).status_code == 409
    assert client.put("/api/custom-scenarios/missing", json=scenario).status_code == 404
    protected = client.delete("/api/custom-scenarios/simple_warehouse")
    assert protected.status_code == 403
    assert "predefined" in protected.json()["detail"]

    invalid = {**scenario, "agents": [{**scenario["agents"][0], "goal": {"x": 2, "y": 2}}]}
    assert client.put("/api/custom-scenarios/audit_case", json=invalid).status_code == 400


def test_delete_nonexistent_custom_scenario_is_404(client):
    response = client.delete("/api/custom-scenarios/does_not_exist")
    assert response.status_code == 404
    assert response.json()["detail"] == "Custom scenario 'does_not_exist' not found"


def test_predefined_scenarios_are_all_protected_and_remain_available(client):
    predefined = set(api_main._SCENARIOS)
    assert predefined == {
        "simple_warehouse",
        "narrow_corridor",
        "congested_warehouse",
        "head_on_bottleneck",
        "four_way_intersection",
        "double_bay_corridor",
    }

    for name in sorted(predefined):
        response = client.delete(f"/api/custom-scenarios/{name}")
        assert response.status_code == 403
        assert name in response.json()["detail"]

    assert set(client.get("/api/scenarios").json()["scenarios"]) == predefined


def test_delete_custom_scenario_does_not_affect_other_custom_scenarios(client, scenario):
    for name in ("delete_me", "keep_me"):
        assert client.post(
            "/api/custom-scenarios",
            json={"name": name, "scenario": scenario},
        ).status_code == 200

    assert client.delete("/api/custom-scenarios/delete_me").status_code == 200
    assert client.get("/api/custom-scenarios/delete_me").status_code == 404
    assert client.get("/api/custom-scenarios/keep_me").status_code == 200
    assert client.get("/api/custom-scenarios").json() == {"scenarios": ["keep_me"]}


def test_custom_scenario_corrupt_storage_is_reported(client, scenario):
    path = api_main._CUSTOM_SCENARIOS_PATH
    path.write_text("{not json", encoding="utf-8")
    response = client.get("/api/custom-scenarios")
    assert response.status_code == 500
    assert "unreadable" in response.json()["detail"]


def test_custom_scenario_load_preserves_state_strategy_and_reset(client, scenario):
    assert client.post("/api/custom-scenarios", json={"name": "audit_case", "scenario": scenario}).status_code == 200
    loaded = client.post(
        "/api/custom-scenario/load",
        json={"name": "audit_case", "strategy": "priority", "max_steps": 4},
    )
    assert loaded.status_code == 200
    initial = loaded.json()
    assert initial["scenario"] == "audit_case"
    assert initial["strategy"] == "priority"
    assert initial["grid_width"] == 6
    assert initial["agents"][0]["goal"] == {"x": 4, "y": 4}

    stepped = client.post("/api/simulate/step").json()
    assert stepped["current_step"] == 1
    reset = client.post("/api/simulate/reset").json()
    assert reset["current_step"] == 0
    assert reset["agents"] == initial["agents"]


def test_custom_scenario_load_rejects_invalid_strategy(client, scenario):
    client.post("/api/custom-scenarios", json={"name": "audit_case", "scenario": scenario})
    response = client.post("/api/custom-scenario/load", json={"name": "audit_case", "strategy": "unknown"})
    assert response.status_code == 400
