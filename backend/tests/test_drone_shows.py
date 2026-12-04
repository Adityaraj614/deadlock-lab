import sys

from fastapi.testclient import TestClient

sys.path.insert(0, r"C:\Users\kumar\OneDrive\Desktop\NVIDIA\deadlock-lab\backend")

from app.api import main as api_main
from app.main import app


def sequence():
    return {
        "formations": [
            {"id": "f1", "type": "circle", "name": "Circle", "count": 3, "spacing": 2, "altitude": 8, "scale": 1, "rotation": {"x": 0, "y": 0, "z": 0}, "position": {"x": 0, "y": 0, "z": 0}, "overrides": {}},
            {"id": "f2", "type": "arrow", "name": "Arrow", "count": 3, "spacing": 3, "altitude": 10, "scale": 1.2, "rotation": {"x": 0, "y": 0.5, "z": 0}, "position": {"x": 2, "y": 0, "z": 1}, "overrides": {"1": [1, 2, 3]}},
        ],
        "transitions": [{"fromId": "f1", "toId": "f2", "duration": 4, "holdDuration": 6}],
    }


def test_drone_show_crud_persists_complete_sequence(tmp_path, monkeypatch):
    monkeypatch.setattr(api_main, "_DRONE_SHOWS_PATH", tmp_path / "shows.json")
    client = TestClient(app)
    created = client.post("/api/drone-shows", json={"name": "Demo", "description": "test", "show": sequence()})
    assert created.status_code == 200
    show_id = created.json()["id"]
    assert client.get("/api/drone-shows").json()["shows"][0]["name"] == "Demo"
    assert client.get(f"/api/drone-shows/{show_id}").json()["transitions"][0]["holdDuration"] == 6
    updated = client.put(f"/api/drone-shows/{show_id}", json={"name": "Renamed", "description": "updated", "show": sequence()})
    assert updated.status_code == 200
    assert updated.json()["name"] == "Renamed"
    assert client.delete(f"/api/drone-shows/{show_id}").status_code == 200
    assert client.get(f"/api/drone-shows/{show_id}").status_code == 404


def test_drone_show_validation_rejects_invalid_transition(tmp_path, monkeypatch):
    monkeypatch.setattr(api_main, "_DRONE_SHOWS_PATH", tmp_path / "shows.json")
    invalid = sequence()
    invalid["transitions"][0]["toId"] = "missing"
    response = TestClient(app).post("/api/drone-shows", json={"name": "Bad", "show": invalid})
    assert response.status_code == 400


def test_drone_show_handles_null_description_and_invalid_formation_fields(tmp_path, monkeypatch):
    monkeypatch.setattr(api_main, "_DRONE_SHOWS_PATH", tmp_path / "shows.json")
    client = TestClient(app)
    created = client.post("/api/drone-shows", json={"name": "NullDesc", "description": None, "show": sequence()})
    assert created.status_code == 200
    assert created.json()["description"] == ""

    bad_type = sequence()
    bad_type["formations"][0]["type"] = "bogus"
    assert client.post("/api/drone-shows", json={"name": "BadType", "show": bad_type}).status_code == 400

    bad_override = sequence()
    bad_override["formations"][0]["overrides"] = {"99": [1, 2, 3]}
    assert client.post("/api/drone-shows", json={"name": "BadOverride", "show": bad_override}).status_code == 400

    bad_scale = sequence()
    bad_scale["formations"][0]["scale"] = 0
    assert client.post("/api/drone-shows", json={"name": "BadScale", "show": bad_scale}).status_code == 400


def test_drone_show_accepts_new_studio_formation_types(tmp_path, monkeypatch):
    monkeypatch.setattr(api_main, "_DRONE_SHOWS_PATH", tmp_path / "shows.json")
    client = TestClient(app)
    for formation_type in ("layered-rings", "double-helix", "torus", "starburst", "galaxy-spiral", "wave-ribbon"):
        payload = sequence()
        payload["formations"][0]["type"] = formation_type
        response = client.post("/api/drone-shows", json={"name": formation_type, "show": payload})
        assert response.status_code == 200, formation_type
