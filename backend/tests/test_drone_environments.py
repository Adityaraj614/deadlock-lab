import sys

from fastapi.testclient import TestClient

sys.path.insert(0, r"C:\Users\kumar\OneDrive\Desktop\NVIDIA\deadlock-lab\backend")

from app.drone.services import environment_store
from app.main import app


def sample_environment(env_id="env_test_1", name="Test Environment"):
    return {
        "id": env_id,
        "name": name,
        "ground": {"width": 120, "depth": 100, "maxAltitude": 120, "type": "grid-only"},
        "boundaryVisible": True,
        "gridVisible": True,
        "groups": [],
        "objects": [
            {
                "id": "obj_1",
                "name": "Suburban Building Type A",
                "type": "kenney-suburban-building-type-a",
                "category": "structure",
                "assetId": "kenney-suburban-building-type-a",
                "assetPath": "../assets/drone-lab/environment/packs/02_Kenney_City_Kit_Suburban/Models/building-type-a.glb",
                "assetCategory": "buildings",
                "position": {"x": -12, "y": 0, "z": 8},
                "rotation": {"x": 0, "y": 1.57, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 11.05, "height": 7.0848, "depth": 8.7389},
                "visible": True,
                "properties": {},
            },
            {
                "id": "obj_2",
                "name": "No-fly zone",
                "type": "no-fly-zone",
                "category": "restricted",
                "position": {"x": 20, "y": 0.12, "z": -15},
                "rotation": {"x": 0, "y": 0, "z": 0},
                "scale": {"x": 1, "y": 1, "z": 1},
                "dimensions": {"width": 18, "height": 0.25, "depth": 12},
                "visible": False,
                "properties": {},
            },
        ],
        "obstacles": [],
        "restrictedZones": ["obj_2"],
        "spawnPoints": [],
    }


def test_drone_environment_crud_persists_full_scene(tmp_path, monkeypatch):
    monkeypatch.setattr(environment_store, "_ENVIRONMENTS_PATH", tmp_path / "environments.json")
    client = TestClient(app)

    created = client.post("/api/drone-environments", json=sample_environment())
    assert created.status_code == 200
    body = created.json()
    assert body["id"] == "env_test_1"
    assert body["ground"]["type"] == "grid-only"
    assert body["objects"][0]["assetId"] == "kenney-suburban-building-type-a"
    assert body["objects"][1]["visible"] is False
    assert body["restrictedZones"] == ["obj_2"]

    listing = client.get("/api/drone-environments").json()["environments"]
    assert len(listing) == 1
    assert listing[0]["name"] == "Test Environment"

    loaded = client.get("/api/drone-environments/env_test_1")
    assert loaded.status_code == 200
    assert loaded.json()["objects"][0]["dimensions"]["width"] == 11.05

    renamed = client.put("/api/drone-environments/env_test_1", json={**body, "name": "Renamed Site"})
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Renamed Site"

    deleted = client.delete("/api/drone-environments/env_test_1")
    assert deleted.status_code == 200
    assert client.get("/api/drone-environments/env_test_1").status_code == 404


def test_drone_environment_validation_rejects_bad_payloads(tmp_path, monkeypatch):
    monkeypatch.setattr(environment_store, "_ENVIRONMENTS_PATH", tmp_path / "environments.json")
    client = TestClient(app)

    bad_name = sample_environment()
    bad_name["name"] = "   "
    assert client.post("/api/drone-environments", json=bad_name).status_code == 400

    dup_obj = sample_environment()
    dup_obj["objects"].append({**dup_obj["objects"][0]})
    assert client.post("/api/drone-environments", json=dup_obj).status_code == 400

    bad_ground = sample_environment()
    bad_ground["ground"]["width"] = 0
    assert client.post("/api/drone-environments", json=bad_ground).status_code == 400
