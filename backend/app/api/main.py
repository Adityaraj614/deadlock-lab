import json
import math
import os
import tempfile
import uuid
from json import JSONDecodeError
from fastapi import FastAPI, HTTPException, Body
from typing import Any, Optional
from pathlib import Path
import yaml
from fastapi.middleware.cors import CORSMiddleware
from app.simulation.multi_agent_executor import CoordinationStrategy
from app.simulation.session import SimulationSession
from app.simulation.engine import SimulationEngine
from app.algorithms.reservation_table import ReservationTable
from app.algorithms.astar import a_star
from app.models.action import Action
from app.models.agent import Agent
from app.models.goal import Goal
from app.models.obstacle import Obstacle
from app.models.position import Position
from app.simulation.state import SimulationState
from app.environments.warehouse_grid import WarehouseGridEnvironment
from pydantic import ValidationError

app = FastAPI(title="Deadlock Lab API")
_SESSION = SimulationSession()

# Add CORS middleware for development origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:8080", "http://localhost:8080"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.options("/health")
def health_options() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health", tags=["general"])
def health_check() -> dict[str, str]:
    return {"status": "ok"}

# --- Custom Scenario Persistence ---

_CUSTOM_SCENARIOS_PATH = Path(__file__).resolve().parents[3] / "configs" / "warehouse_custom_scenarios.json"
_DRONE_SHOWS_PATH = Path(__file__).resolve().parents[3] / "configs" / "drone_shows.json"


def _load_drone_shows() -> dict[str, dict]:
    try:
        with open(_DRONE_SHOWS_PATH, "r", encoding="utf-8") as file:
            data = json.load(file)
    except FileNotFoundError:
        return {}
    except (JSONDecodeError, OSError) as exc:
        raise HTTPException(status_code=500, detail=f"Drone show storage is unreadable: {exc}") from exc
    if not isinstance(data, dict) or not all(isinstance(k, str) and isinstance(v, dict) for k, v in data.items()):
        raise HTTPException(status_code=500, detail="Drone show storage must contain an object of show records")
    return data


def _save_drone_shows(shows: dict[str, dict]) -> None:
    _DRONE_SHOWS_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=_DRONE_SHOWS_PATH.parent,
                                         prefix=f"{_DRONE_SHOWS_PATH.name}.", suffix=".tmp", delete=False) as file:
            temporary_path = file.name
            json.dump(shows, file, indent=2, sort_keys=True)
            file.write("\n")
            file.flush()
            os.fsync(file.fileno())
        os.replace(temporary_path, _DRONE_SHOWS_PATH)
        temporary_path = None
    finally:
        if temporary_path:
            try:
                os.unlink(temporary_path)
            except FileNotFoundError:
                pass


_DRONE_SHOW_TYPES = {
    "line", "circle", "grid", "v", "diamond", "arrow", "sphere", "cube", "helix", "pyramid",
    "layered-rings", "double-helix", "torus", "starburst", "galaxy-spiral", "wave-ribbon",
}


def _is_finite_number(value: Any) -> bool:
    return type(value) in (int, float) and math.isfinite(value)


def _validate_vector3(value: Any, label: str) -> None:
    if value is None:
        return
    if not isinstance(value, dict):
        raise HTTPException(status_code=400, detail=f"{label} must be an object")
    for axis in ("x", "y", "z"):
        if axis in value and not _is_finite_number(value[axis]):
            raise HTTPException(status_code=400, detail=f"{label}.{axis} must be a finite number")


def _validate_drone_show(show: Any) -> dict[str, Any]:
    if not isinstance(show, dict):
        raise HTTPException(status_code=400, detail="Show must be an object")
    formations = show.get("formations", show.get("timeline"))
    transitions = show.get("transitions", [])
    if not isinstance(formations, list) or len(formations) > 5:
        raise HTTPException(status_code=400, detail="Show must contain between zero and five formations")
    if not isinstance(transitions, list) or len(transitions) != max(0, len(formations) - 1):
        raise HTTPException(status_code=400, detail="Show transitions must contain exactly one entry per adjacent formation pair")
    ids: set[str] = set()
    normalized: list[dict] = []
    for index, formation in enumerate(formations):
        if not isinstance(formation, dict):
            raise HTTPException(status_code=400, detail=f"Formation {index + 1} must be an object")
        identifier = formation.get("id")
        if not isinstance(identifier, str) or not identifier.strip() or identifier in ids:
            raise HTTPException(status_code=400, detail=f"Formation {index + 1} has an invalid or duplicate id")
        formation_type = formation.get("type")
        if formation_type is not None and (not isinstance(formation_type, str) or formation_type not in _DRONE_SHOW_TYPES):
            raise HTTPException(status_code=400, detail=f"Formation {identifier} has an unsupported type")
        count = formation.get("count", formation.get("droneCount"))
        if type(count) is not int or not 1 <= count <= 200:
            raise HTTPException(status_code=400, detail=f"Formation {identifier} drone count must be between 1 and 200")
        if "spacing" in formation and (not _is_finite_number(formation["spacing"]) or formation["spacing"] < 0.2):
            raise HTTPException(status_code=400, detail=f"Formation {identifier} spacing must be at least 0.2")
        if "altitude" in formation and (not _is_finite_number(formation["altitude"]) or formation["altitude"] < 0):
            raise HTTPException(status_code=400, detail=f"Formation {identifier} altitude must be non-negative")
        if "scale" in formation and (not _is_finite_number(formation["scale"]) or formation["scale"] < 0.1):
            raise HTTPException(status_code=400, detail=f"Formation {identifier} scale must be at least 0.1")
        if "rotation" in formation:
            _validate_vector3(formation["rotation"], f"Formation {identifier} rotation")
        if "position" in formation:
            _validate_vector3(formation["position"], f"Formation {identifier} position")
        if "overrides" in formation:
            overrides = formation["overrides"]
            if not isinstance(overrides, dict):
                raise HTTPException(status_code=400, detail=f"Formation {identifier} overrides must be an object")
            for key, coords in overrides.items():
                if not isinstance(key, str) or not key.isdigit() or not 0 <= int(key) < count:
                    raise HTTPException(status_code=400, detail=f"Formation {identifier} override '{key}' is out of range")
                if not isinstance(coords, list) or len(coords) != 3 or not all(_is_finite_number(v) for v in coords):
                    raise HTTPException(status_code=400, detail=f"Formation {identifier} override '{key}' must be 3 finite numbers")
        ids.add(identifier)
        normalized.append(formation)
    for index, transition in enumerate(transitions):
        if not isinstance(transition, dict) or transition.get("fromId") != normalized[index]["id"] or transition.get("toId") != normalized[index + 1]["id"]:
            raise HTTPException(status_code=400, detail=f"Transition {index + 1} does not reference adjacent formations")
        for field in ("duration", "holdDuration"):
            value = transition.get(field, 0)
            if not _is_finite_number(value) or value < 0:
                raise HTTPException(status_code=400, detail=f"Transition {field} must be non-negative")
    return {"formations": normalized, "transitions": transitions}


def _coerce_description(value: Any, fallback: str = "") -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    raise HTTPException(status_code=400, detail="Show description must be a string")


def _drone_show_record(show_id: str, name: str, description: str, sequence: dict) -> dict[str, Any]:
    return {"id": show_id, "name": name.strip(), "description": description.strip(),
            "formations": sequence["formations"], "transitions": sequence["transitions"]}


def _load_custom_scenarios() -> dict[str, dict]:
    """Load custom scenarios from JSON file."""
    try:
        with open(_CUSTOM_SCENARIOS_PATH, "r", encoding="utf-8") as file:
            data = json.load(file)
    except FileNotFoundError:
        return {}
    except (JSONDecodeError, OSError) as exc:
        raise HTTPException(status_code=500, detail=f"Custom scenario storage is unreadable: {exc}") from exc
    if not isinstance(data, dict) or not all(
        isinstance(key, str) and isinstance(value, dict) for key, value in data.items()
    ):
        raise HTTPException(status_code=500, detail="Custom scenario storage must contain an object of scenario records")
    return data


def _save_custom_scenarios(scenarios: dict[str, dict]) -> None:
    """Save custom scenarios to JSON file."""
    _CUSTOM_SCENARIOS_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=_CUSTOM_SCENARIOS_PATH.parent,
            prefix=f"{_CUSTOM_SCENARIOS_PATH.name}.",
            suffix=".tmp",
            delete=False,
        ) as file:
            temporary_path = file.name
            json.dump(scenarios, file, indent=2, sort_keys=True)
            file.write("\n")
            file.flush()
            os.fsync(file.fileno())
        os.replace(temporary_path, _CUSTOM_SCENARIOS_PATH)
        temporary_path = None
    finally:
        if temporary_path:
            try:
                os.unlink(temporary_path)
            except FileNotFoundError:
                pass


def _list_custom_scenario_names() -> list[str]:
    return list(_load_custom_scenarios().keys())


# --- Drone Show Persistence ---

@app.get("/api/drone-shows", tags=["drone-show"])
def list_drone_shows() -> dict[str, list[dict[str, Any]]]:
    return {"shows": [{"id": value["id"], "name": value["name"], "description": value.get("description") or ""} for value in _load_drone_shows().values()]}


@app.get("/api/drone-shows/{show_id}", tags=["drone-show"])
def get_drone_show(show_id: str) -> dict[str, Any]:
    show = _load_drone_shows().get(show_id)
    if show is None:
        raise HTTPException(status_code=404, detail=f"Drone show '{show_id}' not found")
    return show


@app.post("/api/drone-shows", tags=["drone-show"])
def create_drone_show(payload: dict = Body(...)) -> dict[str, Any]:
    shows = _load_drone_shows()
    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=400, detail="Show name must be a non-empty string")
    sequence = _validate_drone_show(payload.get("show", payload))
    description = _coerce_description(payload.get("description", ""))
    show_id = uuid.uuid4().hex
    record = _drone_show_record(show_id, name, description, sequence)
    shows[show_id] = record
    _save_drone_shows(shows)
    return record


@app.put("/api/drone-shows/{show_id}", tags=["drone-show"])
def update_drone_show(show_id: str, payload: dict = Body(...)) -> dict[str, Any]:
    shows = _load_drone_shows()
    if show_id not in shows:
        raise HTTPException(status_code=404, detail=f"Drone show '{show_id}' not found")
    name = payload.get("name", shows[show_id].get("name", ""))
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=400, detail="Show name must be a non-empty string")
    sequence = _validate_drone_show(payload.get("show", payload))
    raw_description = payload["description"] if "description" in payload else shows[show_id].get("description", "")
    description = _coerce_description(raw_description)
    record = _drone_show_record(show_id, name, description, sequence)
    shows[show_id] = record
    _save_drone_shows(shows)
    return record


@app.delete("/api/drone-shows/{show_id}", tags=["drone-show"])
def delete_drone_show(show_id: str) -> dict[str, str]:
    shows = _load_drone_shows()
    if show_id not in shows:
        raise HTTPException(status_code=404, detail=f"Drone show '{show_id}' not found")
    del shows[show_id]
    _save_drone_shows(shows)
    return {"message": f"Drone show '{show_id}' deleted successfully"}


def _bad_scenario(message: str) -> HTTPException:
    return HTTPException(status_code=400, detail=message)


def _validate_custom_scenario(scenario: Any) -> dict[str, Any]:
    """Validate and normalize a custom scenario before storage or launch."""
    if not isinstance(scenario, dict):
        raise _bad_scenario("Scenario must be an object")

    width = scenario.get("grid_width")
    height = scenario.get("grid_height")
    if type(width) is not int or not 4 <= width <= 30:
        raise _bad_scenario("grid_width must be an integer between 4 and 30")
    if type(height) is not int or not 4 <= height <= 30:
        raise _bad_scenario("grid_height must be an integer between 4 and 30")

    agents_data = scenario.get("agents")
    goals_data = scenario.get("goals")
    obstacles_data = scenario.get("obstacles", [])
    if not isinstance(agents_data, list) or not agents_data:
        raise _bad_scenario("Scenario must contain at least one agent")
    if not isinstance(goals_data, list):
        raise _bad_scenario("Scenario must contain a goals list")
    if not isinstance(obstacles_data, list):
        raise _bad_scenario("Scenario must contain an obstacles list")

    def position(value: Any, label: str) -> Position:
        if not isinstance(value, dict) or type(value.get("x")) is not int or type(value.get("y")) is not int:
            raise _bad_scenario(f"{label} must contain integer x and y coordinates")
        try:
            result = Position.model_validate(value)
        except ValidationError as exc:
            raise _bad_scenario(f"{label} is invalid: {exc.errors()[0]['msg']}") from exc
        if not (0 <= result.x < width and 0 <= result.y < height):
            raise _bad_scenario(f"{label} is outside the grid")
        return result

    def unique_id(value: Any, label: str, seen: set[str]) -> str:
        if not isinstance(value, str) or not value.strip():
            raise _bad_scenario(f"{label} must be a non-empty string")
        if value in seen:
            raise _bad_scenario(f"Duplicate {label.lower()} '{value}'")
        seen.add(value)
        return value

    agent_ids: set[str] = set()
    agent_positions: set[tuple[int, int]] = set()
    agents: list[Agent] = []
    for index, data in enumerate(agents_data):
        if not isinstance(data, dict):
            raise _bad_scenario(f"Agent at index {index} must be an object")
        agent_id = unique_id(data.get("id"), "agent ID", agent_ids)
        start = position(data.get("position"), f"Agent '{agent_id}' position")
        goal = position(data.get("goal"), f"Agent '{agent_id}' goal")
        start_key = (start.x, start.y)
        if start_key in agent_positions:
            raise _bad_scenario(f"Duplicate agent position {start_key}")
        agent_positions.add(start_key)
        try:
            agents.append(Agent(
                id=agent_id,
                position=start,
                goal=goal,
                priority=data.get("priority", 1),
                speed=data.get("speed", 1.0),
            ))
        except ValidationError as exc:
            raise _bad_scenario(f"Agent '{agent_id}' is invalid: {exc.errors()[0]['msg']}") from exc

    obstacle_ids: set[str] = set()
    obstacle_positions: set[tuple[int, int]] = set()
    obstacles: list[Obstacle] = []
    for index, data in enumerate(obstacles_data):
        if not isinstance(data, dict):
            raise _bad_scenario(f"Obstacle at index {index} must be an object")
        obstacle_id = unique_id(data.get("id"), "obstacle ID", obstacle_ids)
        obstacle_position = position(data.get("position"), f"Obstacle '{obstacle_id}' position")
        obstacle_key = (obstacle_position.x, obstacle_position.y)
        if obstacle_key in obstacle_positions:
            raise _bad_scenario(f"Duplicate obstacle position {obstacle_key}")
        if obstacle_key in agent_positions:
            raise _bad_scenario(f"Obstacle '{obstacle_id}' overlaps an agent position")
        obstacle_positions.add(obstacle_key)
        obstacles.append(Obstacle(
            id=obstacle_id,
            position=obstacle_position,
            is_dynamic=bool(data.get("is_dynamic", False)),
        ))

    goal_ids: set[str] = set()
    goal_positions: set[tuple[int, int]] = set()
    goals: list[Goal] = []
    goals_by_agent: dict[str, list[Goal]] = {}
    for index, data in enumerate(goals_data):
        if not isinstance(data, dict):
            raise _bad_scenario(f"Goal at index {index} must be an object")
        goal_id = unique_id(data.get("id"), "goal ID", goal_ids)
        assigned_agent_id = data.get("assigned_agent_id")
        if not isinstance(assigned_agent_id, str) or assigned_agent_id not in agent_ids:
            raise _bad_scenario(f"Goal '{goal_id}' references a missing agent")
        goal_position = position(data.get("position"), f"Goal '{goal_id}' position")
        goal_key = (goal_position.x, goal_position.y)
        if goal_key in goal_positions:
            raise _bad_scenario(f"Duplicate goal position {goal_key}")
        if goal_key in obstacle_positions:
            raise _bad_scenario(f"Goal '{goal_id}' overlaps an obstacle")
        if goal_key in agent_positions:
            raise _bad_scenario(f"Goal '{goal_id}' overlaps an agent position")
        goal = Goal(
            id=goal_id,
            position=goal_position,
            assigned_agent_id=assigned_agent_id,
            is_completed=bool(data.get("is_completed", False)),
        )
        goal_positions.add(goal_key)
        goals.append(goal)
        goals_by_agent.setdefault(assigned_agent_id, []).append(goal)

    for agent in agents:
        assigned = goals_by_agent.get(agent.id, [])
        if len(assigned) != 1:
            raise _bad_scenario(f"Agent '{agent.id}' must have exactly one assigned goal")
        if agent.goal != assigned[0].position:
            raise _bad_scenario(f"Agent '{agent.id}' goal does not match its assigned goal")
        path = a_star(agent.position, agent.goal, width, height, obstacles)
        if not path.success:
            raise _bad_scenario(f"Agent '{agent.id}' cannot reach its goal: {path.message}")

    return {
        "grid_width": width,
        "grid_height": height,
        "obstacles": [obstacle.model_dump(mode="json") for obstacle in obstacles],
        "agents": [agent.model_dump(mode="json") for agent in agents],
        "goals": [goal.model_dump(mode="json") for goal in goals],
    }


# --- Warehouse Scenario Configuration ---

# Resolve config path relative to this file's location.
# api/main.py is at backend/app/api/main.py; project root is 3 levels up.
_PROJECT_ROOT = Path(__file__).resolve().parents[3]
_CONFIG_PATH = _PROJECT_ROOT / "configs" / "warehouse_scenarios.yaml"

try:
    with open(_CONFIG_PATH, "r", encoding="utf-8") as _f:
        _SCENARIOS: dict[str, dict] = yaml.safe_load(_f) or {}
except Exception:  # pragma: no cover - filesystem guard
    _SCENARIOS = {}

def _list_scenario_names() -> list[str]:
    return list(_SCENARIOS.keys())


def _load_scenario(name: str) -> dict[str, Any]:
    scenario = _SCENARIOS.get(name)
    if scenario is None:
        raise HTTPException(status_code=404, detail=f"Scenario '{name}' not found")
    return scenario


@app.get("/api/scenarios", tags=["warehouse"])
def list_scenarios() -> dict[str, list[str]]:
    return {"scenarios": _list_scenario_names()}


@app.get("/api/scenarios/{name}", tags=["warehouse"])
def get_scenario(name: str) -> dict[str, Any]:
    if name in _SCENARIOS:
        return _load_scenario(name)
    scenario = _load_custom_scenarios().get(name)
    if scenario is None:
        raise HTTPException(status_code=404, detail=f"Scenario '{name}' not found")
    return scenario


# --- Custom Scenario Management ---

@app.get("/api/custom-scenarios", tags=["warehouse"])
def list_custom_scenarios() -> dict[str, list[str]]:
    return {"scenarios": _list_custom_scenario_names()}


@app.post("/api/custom-scenarios", tags=["warehouse"])
def create_custom_scenario(
    name: str = Body(..., embed=True),
    scenario: dict = Body(...),
) -> dict[str, Any]:
    """Create a new custom scenario."""
    custom_scenarios = _load_custom_scenarios()

    # Check if a scenario with this name already exists
    if name in custom_scenarios:
        raise HTTPException(
            status_code=409, detail=f"Custom scenario '{name}' already exists"
        )

    # Check if name conflicts with a predefined scenario
    if name in _SCENARIOS:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot overwrite predefined scenario '{name}'",
        )

    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=400, detail="Scenario name must be a non-empty string")

    custom_scenarios[name] = _validate_custom_scenario(scenario)
    _save_custom_scenarios(custom_scenarios)

    return {"id": name, "name": name, "message": "Custom scenario created successfully"}


@app.get("/api/custom-scenarios/{name}", tags=["warehouse"])
def get_custom_scenario(name: str) -> dict[str, Any]:
    """Load a saved custom scenario."""
    custom_scenarios = _load_custom_scenarios()
    scenario = custom_scenarios.get(name)
    if scenario is None:
        raise HTTPException(status_code=404, detail=f"Custom scenario '{name}' not found")
    return scenario


@app.put("/api/custom-scenarios/{name}", tags=["warehouse"])
def update_custom_scenario(
    name: str, scenario: dict = Body(...),
) -> dict[str, Any]:
    """Update an existing custom scenario."""
    custom_scenarios = _load_custom_scenarios()

    if name not in custom_scenarios:
        raise HTTPException(
            status_code=404, detail=f"Custom scenario '{name}' not found"
        )

    # Check if updating would overwrite a predefined scenario
    if name in _SCENARIOS:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot overwrite predefined scenario '{name}'",
        )

    custom_scenarios[name] = _validate_custom_scenario(scenario)
    _save_custom_scenarios(custom_scenarios)

    return {"id": name, "name": name, "message": "Custom scenario updated successfully"}


@app.delete("/api/custom-scenarios/{name}", tags=["warehouse"])
def delete_custom_scenario(name: str) -> dict[str, str]:
    """Delete a custom scenario with confirmation."""
    # Predefined YAML scenarios are protected independently of custom storage.
    # Check this first so a request for a protected name is never reported as
    # a misleading "custom scenario not found" response.
    if name in _SCENARIOS:
        raise HTTPException(
            status_code=403, detail=f"Cannot delete predefined scenario '{name}'"
        )

    custom_scenarios = _load_custom_scenarios()

    if name not in custom_scenarios:
        raise HTTPException(
            status_code=404, detail=f"Custom scenario '{name}' not found"
        )

    del custom_scenarios[name]
    _save_custom_scenarios(custom_scenarios)

    return {"message": f"Custom scenario '{name}' deleted successfully"}


@app.post("/api/custom-scenario/load", tags=["warehouse"])
def load_custom_scenario(
    name: str = Body(..., embed=True),
    strategy: str = Body("full", embed=True),
    max_steps: int = Body(100, embed=True),
    rl_model_id: str | None = Body(None, embed=True),
) -> dict[str, Any]:
    """Load a saved custom scenario into the simulation."""
    custom_scenarios = _load_custom_scenarios()
    scenario = custom_scenarios.get(name)
    if scenario is None:
        raise HTTPException(status_code=404, detail=f"Custom scenario '{name}' not found")

    scenario = _validate_custom_scenario(scenario)

    # Validate strategy
    strategy_value = _parse_strategy(strategy)
    if type(max_steps) is not int or max_steps < 1:
        raise HTTPException(status_code=400, detail="max_steps must be a positive integer")

    # Convert custom scenario data to WarehouseGridEnvironment
    grid_width = scenario["grid_width"]
    grid_height = scenario["grid_height"]

    environment = WarehouseGridEnvironment(grid_width=grid_width, grid_height=grid_height)

    for obs in scenario.get("obstacles", []):
        position = Position(x=obs["position"]["x"], y=obs["position"]["y"])
        obstacle = Obstacle(id=obs["id"], position=position, is_dynamic=obs.get("is_dynamic", False))
        environment.add_obstacle(obstacle)

    for agent_data in scenario.get("agents", []):
        position = Position(x=agent_data["position"]["x"], y=agent_data["position"]["y"])
        goal_position = Position(x=agent_data["goal"]["x"], y=agent_data["goal"]["y"])
        agent = Agent(
            id=agent_data["id"],
            position=position,
            goal=goal_position,
            priority=agent_data.get("priority", 1),
            speed=agent_data.get("speed", 1.0),
        )
        environment.place_agent(agent)
    for goal_data in scenario.get("goals", []):
        environment.place_goal(Goal.model_validate(goal_data))

    state = _build_state_from_environment(environment)
    try:
        _SESSION.load_state(
            name,
            state,
            strategy=strategy_value,
            max_steps=max_steps,
            rl_model_id=rl_model_id,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return _SESSION.serialize_state()


def _build_state_from_environment(env: WarehouseGridEnvironment) -> SimulationState:
    """Convert a validated warehouse environment into an independent state."""
    return SimulationState(
        grid_width=env.grid_width,
        grid_height=env.grid_height,
        agents=[agent.model_copy(deep=True) for agent in env.agents],
        obstacles=[obstacle.model_copy(deep=True) for obstacle in env.obstacles],
        goals=[goal.model_copy(deep=True) for goal in env.goals],
    )


# --- Simulation Lifecycle Endpoints ---

def _require_session() -> SimulationSession:
    if not _SESSION.loaded:
        raise HTTPException(status_code=409, detail="Load a scenario first")
    return _SESSION


def _parse_strategy(value: str | None) -> CoordinationStrategy | str:
    if value is None:
        return "rl" if _SESSION.policy_mode == "rl" else _SESSION.strategy
    if isinstance(value, str) and value.lower() == "rl":
        return "rl"
    try:
        return CoordinationStrategy(value.lower())
    except (AttributeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid strategy '{value}'") from exc


def _parse_actions(options: dict | None) -> list[Action] | None:
    if not options or "actions" not in options:
        return None
    raw_actions = options["actions"]
    if not isinstance(raw_actions, list):
        raise HTTPException(status_code=400, detail="actions must be a list")
    if not raw_actions:
        return None
    try:
        return [Action.model_validate(item) for item in raw_actions]
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid action: {exc}") from exc


@app.post("/api/simulate/step", tags=["simulation"])
def simulate_step(options: dict | None = Body(default=None)) -> dict:
    session = _require_session()
    if options and ("strategy" in options or "rl_model_id" in options):
        try:
            session.set_strategy(
                _parse_strategy(options.get("strategy")),
                rl_model_id=options.get("rl_model_id"),
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
    try:
        session.step(_parse_actions(options))
        return session.serialize_state()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@app.post("/api/simulate/run", tags=["simulation"])
def simulate_run(options: dict | None = Body(default=None)) -> dict:
    session = _require_session()
    options = options or {}
    if "strategy" in options or "rl_model_id" in options:
        try:
            session.set_strategy(
                _parse_strategy(options.get("strategy")),
                rl_model_id=options.get("rl_model_id"),
            )
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
    if "actions" in options:
        raise HTTPException(status_code=400, detail="actions are supported by the step endpoint only")
    steps = options.get("steps", options.get("max_steps"))
    if steps is not None and (not isinstance(steps, int) or steps < 1):
        raise HTTPException(status_code=400, detail="steps must be a positive integer")
    session.run(steps)
    return session.serialize_state()

@app.post("/api/simulate/reset", tags=["simulation"])
def simulate_reset() -> dict:
    try:
        _SESSION.reset()
        return _SESSION.serialize_state()
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

@app.post("/api/scenario/load/{name}", tags=["warehouse"])
def simulate_load_scenario(name: str, options: dict | None = Body(default=None)) -> dict:
    options = options or {}
    strategy = _parse_strategy(options.get("strategy")) if options.get("strategy") else CoordinationStrategy.FULL
    rl_model_id = options.get("rl_model_id")
    max_steps = options.get("max_steps", 100)
    if not isinstance(max_steps, int):
        raise HTTPException(status_code=400, detail="max_steps must be an integer")
    try:
        _SESSION.load(name, strategy=strategy, max_steps=max_steps, rl_model_id=rl_model_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=404 if "not found" in str(exc).lower() else 400, detail=str(exc)) from exc
    return _SESSION.serialize_state()

# --- Metrics Endpoint ---

@app.get("/api/metrics", tags=["metrics"])
def get_metrics() -> dict:
    if not _SESSION.loaded:
        return SimulationSession().metrics.to_dict()
    return _SESSION.metrics.to_dict()


@app.post("/api/simulate/pause", tags=["simulation"])
def simulate_pause() -> dict:
    try:
        _SESSION.pause()
        return _SESSION.serialize_state()
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.post("/api/simulate/resume", tags=["simulation"])
def simulate_resume() -> dict:
    try:
        _SESSION.resume()
        return _SESSION.serialize_state()
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.get("/api/simulate/replay", tags=["simulation"])
def get_replay() -> dict:
    return {"snapshots": _SESSION.replay}


# --- Experiment Endpoints ---

from app.experiment import add_experiment_routes
from app.drone.api.router import router as drone_router
from app.drone.experiments.router import router as drone_experiments_router
from app.hospitality.rl.router import router as hospitality_rl_router
from app.hospitality.experiments.router import router as hospitality_experiments_router
from app.hospitality.router import router as hospitality_router
from app.hospitality.custom_router import router as hospitality_custom_router
from app.rl.router import router as rl_router

add_experiment_routes(app)
app.include_router(drone_router)
app.include_router(drone_experiments_router)
app.include_router(rl_router)
app.include_router(hospitality_router)
app.include_router(hospitality_custom_router)
app.include_router(hospitality_rl_router)
app.include_router(hospitality_experiments_router)
