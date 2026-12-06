import sys

from fastapi.testclient import TestClient

sys.path.insert(0, r"C:\Users\kumar\OneDrive\Desktop\NVIDIA\deadlock-lab\backend")

from app.drone.api import router as drone_router
from app.drone.services import environment_store, mission_store
from app.drone.simulation.mission_session import MissionExecutionSession
from app.drone.simulation.sar_engine import SearchAndRescueSimulation
from app.main import app


def _sample_env(env_id="env_sar_1"):
    return {
        "id": env_id,
        "name": "SAR Test Sector",
        "ground": {"width": 120, "depth": 100, "maxAltitude": 90, "type": "grid-only"},
        "boundaryVisible": True,
        "gridVisible": True,
        "groups": [],
        "objects": [
            {
                "id": "bldg_1",
                "name": "Central Building",
                "type": "building",
                "category": "structure",
                "position": {"x": 0, "y": 6, "z": 0},
                "rotation": {"x": 0, "y": 0, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 12, "height": 14, "depth": 12},
                "visible": True,
                "properties": {},
            },
            {
                "id": "nfz_1",
                "name": "No-fly zone",
                "type": "no-fly-zone",
                "category": "restricted",
                "position": {"x": -30, "y": 0.12, "z": -20},
                "rotation": {"x": 0, "y": 0, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 14, "height": 0.25, "depth": 12},
                "visible": True,
                "properties": {},
            },
        ],
        "obstacles": [],
        "restrictedZones": ["nfz_1"],
        "spawnPoints": [],
    }


def _sample_mission(env_id="env_sar_1"):
    return {
        "name": "North Ridge Search",
        "type": "Search & Rescue",
        "description": "Locate missing hikers across two sectors",
        "objective": "Sweep both search sectors and detect targets",
        "environmentId": env_id,
        "drones": [
            {"id": "DR-01", "role": "Search Lead", "startPosition": {"x": -40, "y": 10, "z": 30}},
            {"id": "DR-02", "role": "Search Support", "startPosition": {"x": 0, "y": 10, "z": 35}},
            {"id": "DR-03", "role": "Relay / Mapping", "startPosition": {"x": 40, "y": 10, "z": 30}},
        ],
        "zones": [
            {
                "id": "zone-1",
                "name": "Alpha Sector",
                "position": {"x": -25, "y": 0, "z": 12},
                "width": 18,
                "depth": 14,
                "priority": 5,
                "assignedDroneId": "DR-01",
                "enabled": True,
            },
            {
                "id": "zone-2",
                "name": "Bravo Sector",
                "position": {"x": 26, "y": 0, "z": -12},
                "width": 18,
                "depth": 14,
                "priority": 3,
                "assignedDroneId": "DR-02",
                "enabled": True,
            },
        ],
        "settings": {
            "flightAltitude": 10,
            "cruiseSpeed": 12,
            "searchSpeed": 8,
            "minSeparation": 3,
            "seed": 7,
            "targetCount": 2,
            "returnHomeOnComplete": True,
        },
    }


def _setup_stores(tmp_path, monkeypatch):
    monkeypatch.setattr(environment_store, "_ENVIRONMENTS_PATH", tmp_path / "environments.json")
    monkeypatch.setattr(mission_store, "_MISSIONS_PATH", tmp_path / "missions.json")
    monkeypatch.setattr(drone_router, "_MISSION_SESSION", MissionExecutionSession(tick_interval=0.05))
    environment_store.save_environment(_sample_env())


def test_mission_crud_and_validation(tmp_path, monkeypatch):
    _setup_stores(tmp_path, monkeypatch)
    client = TestClient(app)

    # Create
    res = client.post("/api/drone-missions", json=_sample_mission())
    assert res.status_code == 200
    created = res.json()
    mid = created["id"]
    assert created["name"] == "North Ridge Search"
    assert created["environmentMeta"]["name"] == "SAR Test Sector"
    assert created["environmentMissing"] is False

    # List & Get
    listed = client.get("/api/drone-missions").json()["missions"]
    assert len(listed) == 1
    assert listed[0]["id"] == mid

    fetched = client.get(f"/api/drone-missions/{mid}")
    assert fetched.status_code == 200
    assert len(fetched.json()["zones"]) == 2

    # Update without duplicating
    updated = client.put(f"/api/drone-missions/{mid}", json={**created, "name": "North Ridge Updated"})
    assert updated.status_code == 200
    assert updated.json()["id"] == mid
    assert updated.json()["name"] == "North Ridge Updated"
    assert len(client.get("/api/drone-missions").json()["missions"]) == 1

    # Missing environment flagged gracefully on list/get
    environment_store.delete_environment("env_sar_1")
    after_env_del = client.get(f"/api/drone-missions/{mid}").json()
    assert after_env_del["environmentMissing"] is True

    # Cannot start when environment is deleted
    start_missing = client.post(f"/api/drone-missions/{mid}/start")
    assert start_missing.status_code == 409

    # Delete mission
    deleted = client.delete(f"/api/drone-missions/{mid}")
    assert deleted.status_code == 200
    assert client.get(f"/api/drone-missions/{mid}").status_code == 404


def test_mission_validation_rejects_invalid_configurations(tmp_path, monkeypatch):
    _setup_stores(tmp_path, monkeypatch)
    client = TestClient(app)

    # Too few drones
    bad_fleet = _sample_mission()
    bad_fleet["drones"] = bad_fleet["drones"][:2]
    assert client.post("/api/drone-missions/validate", json=bad_fleet).status_code == 400

    # Duplicate drone IDs
    dup_drone = _sample_mission()
    dup_drone["drones"][1]["id"] = "DR-01"
    assert client.post("/api/drone-missions/validate", json=dup_drone).status_code == 400

    # No zones
    no_zones = _sample_mission()
    no_zones["zones"] = []
    assert client.post("/api/drone-missions/validate", json=no_zones).status_code == 400

    # Zone assigned to nonexistent drone
    bad_assign = _sample_mission()
    bad_assign["zones"][0]["assignedDroneId"] = "DR-99"
    assert client.post("/api/drone-missions/validate", json=bad_assign).status_code == 400

    # Missing environment
    bad_env = _sample_mission(env_id="does_not_exist")
    assert client.post("/api/drone-missions/validate", json=bad_env).status_code == 400


def test_sar_simulation_completes_deterministically_and_respects_controls(tmp_path, monkeypatch):
    _setup_stores(tmp_path, monkeypatch)
    env = environment_store.get_environment("env_sar_1")
    mission = mission_store.save_mission(_sample_mission())

    # Direct deterministic simulation test
    sim = SearchAndRescueSimulation(mission, env)
    sim.start()
    assert sim.status == "running"

    for _ in range(400):
        sim.step(0.2)
        if sim.status == "completed":
            break

    assert sim.status == "completed"
    state = sim.serialize_state()
    assert state["metrics"]["completedZones"] == 2
    assert state["metrics"]["targetsDetected"] == 2
    assert state["metrics"]["missionProgress"] == 100.0
    assert all(d["state"] == "completed" for d in state["drones"])

    # Verify obstacle avoidance: DR-02 went around central building (6m half-size + 1.5m margin = 7.5m)
    # Check no trail point of DR-02 penetrated inside central building core [-5, 5] x [-5, 5]
    dr02 = next(d for d in state["drones"] if d["id"] == "DR-02")
    for pt in dr02["trail"]:
        assert not (-5.0 <= pt["x"] <= 5.0 and -5.0 <= pt["z"] <= 5.0)

    # Session lifecycle control guards via API
    client = TestClient(app)
    assert client.post("/api/drone-missions/execution/pause").status_code == 409
    assert client.post("/api/drone-missions/execution/resume").status_code == 409
    assert client.get("/api/drone-missions/execution/results").status_code == 404

    started = client.post(f"/api/drone-missions/{mission['id']}/start")
    assert started.status_code == 200
    assert started.json()["status"] == "running"

    paused = client.post("/api/drone-missions/execution/pause")
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"

    # Cannot pause twice
    assert client.post("/api/drone-missions/execution/pause").status_code == 409

    resumed = client.post("/api/drone-missions/execution/resume")
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "running"

    reset = client.post("/api/drone-missions/execution/reset")
    assert reset.status_code == 200
    assert reset.json()["status"] == "ready"
    assert reset.json()["metrics"]["elapsedTime"] == 0.0
