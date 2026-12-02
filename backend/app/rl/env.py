"""Gymnasium-compatible RL environment wrapping the existing Warehouse Lab simulator."""

from __future__ import annotations

from collections import deque
from typing import Any, Callable, Optional

import gymnasium as gym
from gymnasium import spaces
import numpy as np

from app.algorithms.astar import a_star
from app.environments.scenario_loader import load_scenario
from app.environments.warehouse_grid import WarehouseGridEnvironment
from app.metrics.metrics import SimulationMetrics
from app.models.action import Action, ActionType
from app.models.agent import Agent, AgentStatus
from app.models.goal import Goal
from app.models.obstacle import Obstacle
from app.models.position import Position
from app.simulation.engine import SimulationEngine
from app.simulation.multi_agent_executor import MultiAgentExecutor
from app.simulation.state import SimulationState


ACTION_LIST: tuple[ActionType, ...] = (
    ActionType.MOVE_UP,
    ActionType.MOVE_DOWN,
    ActionType.MOVE_LEFT,
    ActionType.MOVE_RIGHT,
    ActionType.WAIT,
)

ACTION_TO_INDEX: dict[ActionType, int] = {
    action_type: idx for idx, action_type in enumerate(ACTION_LIST)
}

CARDINAL_DELTAS: tuple[tuple[int, int], ...] = (
    (0, -1),  # UP
    (0, 1),   # DOWN
    (-1, 0),  # LEFT
    (1, 0),   # RIGHT
)

LOCAL_PATCH_RADIUS = 3
LOCAL_PATCH_SIZE = 2 * LOCAL_PATCH_RADIUS + 1  # 7x7
NEAREST_K_AGENTS = 3
COORD_CONTEXT_DIM = 16
TEAM_STATE_DIM = 8
OBS_DIM = (
    11
    + 4
    + (LOCAL_PATCH_SIZE * LOCAL_PATCH_SIZE * 4)
    + (NEAREST_K_AGENTS * 6)
    + 1
    + len(ACTION_LIST)
    + COORD_CONTEXT_DIM
)  # 251
CRITIC_OBS_DIM = OBS_DIM + TEAM_STATE_DIM  # 259

PREDEFINED_SCENARIOS: tuple[str, ...] = (
    "simple_warehouse",
    "narrow_corridor",
    "congested_warehouse",
    "head_on_bottleneck",
    "four_way_intersection",
    "double_bay_corridor",
)


def _compute_bfs_distance_map(
    goal: Position,
    grid_width: int,
    grid_height: int,
    obstacle_set: set[tuple[int, int]],
) -> np.ndarray:
    """Compute shortest-path distances from every walkable cell to *goal*."""
    inf_val = grid_width * grid_height + 10
    dist = np.full((grid_height, grid_width), inf_val, dtype=np.int32)
    gx, gy = goal.x, goal.y
    if not (0 <= gx < grid_width and 0 <= gy < grid_height) or (gx, gy) in obstacle_set:
        return dist

    dist[gy, gx] = 0
    queue: deque[tuple[int, int]] = deque([(gx, gy)])
    while queue:
        cx, cy = queue.popleft()
        next_d = dist[cy, cx] + 1
        for dx, dy in CARDINAL_DELTAS:
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < grid_width and 0 <= ny < grid_height:
                if (nx, ny) not in obstacle_set and dist[ny, nx] > next_d:
                    dist[ny, nx] = next_d
                    queue.append((nx, ny))
    return dist


class StateObservationHelper:
    """Builds fixed-size egocentric actor observations, centralized critic states, and action masks."""

    def __init__(self, max_steps: int = 100) -> None:
        self.max_steps = max_steps
        self._obstacle_set: set[tuple[int, int]] = set()
        self._bfs_maps: dict[str, np.ndarray] = {}
        self._prev_actions: dict[str, int] = {}
        self._last_positions: dict[str, tuple[int, int]] = {}
        self._consecutive_stalls: dict[str, int] = {}
        self._last_conflicts: set[str] = set()
        self._last_deadlocked: set[str] = set()

    def reset(self, state: SimulationState, max_steps: int | None = None) -> None:
        if max_steps is not None:
            self.max_steps = max_steps
        self._obstacle_set = {
            (obs.position.x, obs.position.y) for obs in state.obstacles
        }
        self._bfs_maps = {
            agent.id: _compute_bfs_distance_map(
                agent.goal, state.grid_width, state.grid_height, self._obstacle_set
            )
            for agent in state.agents
        }
        self._prev_actions = {}
        self._last_positions = {
            agent.id: (agent.position.x, agent.position.y) for agent in state.agents
        }
        self._consecutive_stalls = {agent.id: 0 for agent in state.agents}
        self._last_conflicts = set()
        self._last_deadlocked = set()

    def record_actions(
        self,
        actions: dict[str, int],
        state: Optional[SimulationState] = None,
        conflicts: Optional[set[str]] = None,
        deadlocked: Optional[set[str]] = None,
    ) -> None:
        self._prev_actions.update(actions)
        if conflicts is not None:
            self._last_conflicts = set(conflicts)
        if deadlocked is not None:
            self._last_deadlocked = set(deadlocked)
        if state is not None:
            for agent in state.agents:
                pos = (agent.position.x, agent.position.y)
                if agent.position == agent.goal or agent.status == AgentStatus.COMPLETED:
                    self._consecutive_stalls[agent.id] = 0
                elif pos == self._last_positions.get(agent.id):
                    self._consecutive_stalls[agent.id] = self._consecutive_stalls.get(agent.id, 0) + 1
                else:
                    self._consecutive_stalls[agent.id] = 0
                self._last_positions[agent.id] = pos

    def _ensure_bfs_map(self, state: SimulationState, agent: Agent) -> np.ndarray:
        bfs = self._bfs_maps.get(agent.id)
        if bfs is None or bfs.shape != (state.grid_height, state.grid_width):
            self._obstacle_set = {
                (obs.position.x, obs.position.y) for obs in state.obstacles
            }
            bfs = _compute_bfs_distance_map(
                agent.goal, state.grid_width, state.grid_height, self._obstacle_set
            )
            self._bfs_maps[agent.id] = bfs
        return bfs

    def bfs_distance(self, agent: Agent, pos: Optional[tuple[int, int]] = None) -> int:
        px, py = pos if pos is not None else (agent.position.x, agent.position.y)
        bfs = self._bfs_maps.get(agent.id)
        if bfs is None:
            bfs = _compute_bfs_distance_map(
                agent.goal,
                max(px + 1, agent.goal.x + 1, 10),
                max(py + 1, agent.goal.y + 1, 10),
                self._obstacle_set,
            )
            self._bfs_maps[agent.id] = bfs
        if 0 <= py < bfs.shape[0] and 0 <= px < bfs.shape[1]:
            return int(bfs[py, px])
        return abs(px - agent.goal.x) + abs(py - agent.goal.y)

    def free_degree(self, x: int, y: int, width: int, height: int) -> int:
        deg = 0
        for dx, dy in CARDINAL_DELTAS:
            nx, ny = x + dx, y + dy
            if 0 <= nx < width and 0 <= ny < height and (nx, ny) not in self._obstacle_set:
                deg += 1
        return deg

    def build_action_mask(self, state: SimulationState, agent_id: str) -> np.ndarray:
        """Return bool mask of length 5 (UP, DOWN, LEFT, RIGHT, WAIT) for physically valid moves."""
        agent = next((a for a in state.agents if a.id == agent_id), None)
        if agent is None:
            raise ValueError(f"Agent '{agent_id}' not found")
        mask = np.zeros(len(ACTION_LIST), dtype=bool)
        mask[ACTION_TO_INDEX[ActionType.WAIT]] = True
        if agent.position == agent.goal or agent.status == AgentStatus.COMPLETED:
            return mask
        if not self._obstacle_set and state.obstacles:
            self._obstacle_set = {(obs.position.x, obs.position.y) for obs in state.obstacles}
        w, h = state.grid_width, state.grid_height
        ax, ay = agent.position.x, agent.position.y
        for idx, (dx, dy) in enumerate(CARDINAL_DELTAS):
            nx, ny = ax + dx, ay + dy
            if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in self._obstacle_set:
                mask[idx] = True
        return mask

    def build_all_action_masks(self, state: SimulationState) -> dict[str, np.ndarray]:
        return {agent.id: self.build_action_mask(state, agent.id) for agent in state.agents}

    def build_observation(self, state: SimulationState, agent_id: str) -> np.ndarray:
        """Build the 251-dim float32 decentralized egocentric observation vector for *agent_id*."""
        agent = next((a for a in state.agents if a.id == agent_id), None)
        if agent is None:
            raise ValueError(f"Agent '{agent_id}' not found")

        w = state.grid_width
        h = state.grid_height
        ax, ay = agent.position.x, agent.position.y
        gx, gy = agent.goal.x, agent.goal.y
        bfs = self._ensure_bfs_map(state, agent)

        cur_bfs = float(bfs[ay, ax])
        max_dist = float(max(w + h, 1))
        at_goal = 1.0 if agent.position == agent.goal or agent.status == AgentStatus.COMPLETED else 0.0
        blocked_flag = 1.0 if agent.status in (AgentStatus.WAITING, AgentStatus.BLOCKED) else 0.0
        rem_steps = max(0.0, (self.max_steps - state.current_step) / float(max(self.max_steps, 1)))
        stall_norm = min(self._consecutive_stalls.get(agent_id, 0) / 5.0, 1.0)

        self_feats = np.array(
            [
                ax / float(max(w - 1, 1)),
                ay / float(max(h - 1, 1)),
                (gx - ax) / float(max(w, 1)),
                (gy - ay) / float(max(h, 1)),
                float(np.sign(gx - ax)),
                float(np.sign(gy - ay)),
                min(cur_bfs / max_dist, 1.0),
                at_goal,
                blocked_flag,
                rem_steps,
                stall_norm,
            ],
            dtype=np.float32,
        )

        # 4-neighbor BFS gradient deltas + free-degree indicator
        bfs_deltas = np.zeros(4, dtype=np.float32)
        free_degree = 0
        for idx, (dx, dy) in enumerate(CARDINAL_DELTAS):
            nx, ny = ax + dx, ay + dy
            if not (0 <= nx < w and 0 <= ny < h) or (nx, ny) in self._obstacle_set:
                bfs_deltas[idx] = -1.0
            else:
                free_degree += 1
                nb_dist = float(bfs[ny, nx])
                if nb_dist < cur_bfs:
                    bfs_deltas[idx] = 1.0
                elif nb_dist == cur_bfs:
                    bfs_deltas[idx] = 0.0
                else:
                    bfs_deltas[idx] = -0.5

        other_by_pos: dict[tuple[int, int], Agent] = {
            (other.position.x, other.position.y): other
            for other in state.agents
            if other.id != agent_id
        }

        patch = np.zeros((LOCAL_PATCH_SIZE, LOCAL_PATCH_SIZE, 4), dtype=np.float32)
        for py in range(LOCAL_PATCH_SIZE):
            wy = ay + (py - LOCAL_PATCH_RADIUS)
            for px in range(LOCAL_PATCH_SIZE):
                wx = ax + (px - LOCAL_PATCH_RADIUS)
                if not (0 <= wx < w and 0 <= wy < h) or (wx, wy) in self._obstacle_set:
                    patch[py, px, 0] = 1.0
                if (wx, wy) in other_by_pos:
                    other = other_by_pos[(wx, wy)]
                    is_done = other.position == other.goal or other.status == AgentStatus.COMPLETED
                    patch[py, px, 1] = 0.5 if is_done else 1.0
                    to_self_x = ax - wx
                    to_self_y = ay - wy
                    ogx = other.goal.x - wx
                    ogy = other.goal.y - wy
                    dot = to_self_x * ogx + to_self_y * ogy
                    if not is_done:
                        patch[py, px, 2] = 1.0 if dot > 0 else (-0.5 if dot < 0 else 0.0)
                if wx == gx and wy == gy:
                    patch[py, px, 3] = 1.0

        others = sorted(
            (other for other in state.agents if other.id != agent_id),
            key=lambda o: (abs(o.position.x - ax) + abs(o.position.y - ay), o.id),
        )
        nearest_feats = np.zeros(NEAREST_K_AGENTS * 6, dtype=np.float32)
        for idx, other in enumerate(others[:NEAREST_K_AGENTS]):
            base = idx * 6
            is_done = 1.0 if (other.position == other.goal or other.status == AgentStatus.COMPLETED) else 0.0
            has_higher_priority = 1.0 if (agent.priority, agent.id) < (other.priority, other.id) else -1.0
            nearest_feats[base : base + 6] = [
                (other.position.x - ax) / float(max(w, 1)),
                (other.position.y - ay) / float(max(h, 1)),
                (other.goal.x - other.position.x) / float(max(w, 1)),
                (other.goal.y - other.position.y) / float(max(h, 1)),
                is_done,
                has_higher_priority,
            ]

        degree_feat = np.array([free_degree / 4.0], dtype=np.float32)
        prev_action_vec = np.zeros(len(ACTION_LIST), dtype=np.float32)
        prev_idx = self._prev_actions.get(agent_id)
        if prev_idx is not None and 0 <= prev_idx < len(ACTION_LIST):
            prev_action_vec[prev_idx] = 1.0

        # New local coordination context (16 floats)
        neighbor_occ = np.zeros(4, dtype=np.float32)
        oncoming_corridor = np.zeros(4, dtype=np.float32)
        passing_bay_escape = np.zeros(4, dtype=np.float32)

        active_others = [
            o for o in others if not (o.position == o.goal or o.status == AgentStatus.COMPLETED)
        ]
        nearest_threat: Optional[Agent] = None
        nearest_threat_dist = 999
        for o in active_others:
            d = abs(o.position.x - ax) + abs(o.position.y - ay)
            if d <= 4:
                nearest_threat = o
                nearest_threat_dist = d
                break

        threat_bfs: Optional[np.ndarray] = None
        threat_cur_d = 0
        if nearest_threat is not None:
            threat_bfs = self._ensure_bfs_map(state, nearest_threat)
            threat_cur_d = int(threat_bfs[nearest_threat.position.y, nearest_threat.position.x])

        for idx, (dx, dy) in enumerate(CARDINAL_DELTAS):
            nx, ny = ax + dx, ay + dy
            if not (0 <= nx < w and 0 <= ny < h) or (nx, ny) in self._obstacle_set:
                neighbor_occ[idx] = -1.0
                continue
            occ = other_by_pos.get((nx, ny))
            if occ is not None:
                occ_done = occ.position == occ.goal or occ.status == AgentStatus.COMPLETED
                neighbor_occ[idx] = 0.5 if occ_done else 1.0
            else:
                neighbor_occ[idx] = 0.0
                # Check if stepping to (nx, ny) clears the nearest threat's shortest path
                if nearest_threat is not None and threat_bfs is not None:
                    threat_here_d = int(threat_bfs[ay, ax])
                    threat_nb_d = int(threat_bfs[ny, nx])
                    # Off-corridor / off-threat-path cell: does not bring the threat closer
                    if threat_nb_d >= threat_here_d and threat_nb_d >= threat_cur_d:
                        passing_bay_escape[idx] = 1.0
                    else:
                        passing_bay_escape[idx] = 0.25
                else:
                    passing_bay_escape[idx] = 0.5

            # Look 1-2 cells ahead in this direction for oncoming active agents
            for step_dist, strength in ((1, 1.0), (2, 0.65)):
                lx, ly = ax + dx * step_dist, ay + dy * step_dist
                if not (0 <= lx < w and 0 <= ly < h) or (lx, ly) in self._obstacle_set:
                    break
                ahead = other_by_pos.get((lx, ly))
                if ahead is not None and not (ahead.position == ahead.goal or ahead.status == AgentStatus.COMPLETED):
                    ahead_bfs = self._ensure_bfs_map(state, ahead)
                    prev_x, prev_y = lx - dx, ly - dy
                    if 0 <= prev_x < w and 0 <= prev_y < h and (prev_x, prev_y) not in self._obstacle_set:
                        if int(ahead_bfs[prev_y, prev_x]) < int(ahead_bfs[ly, lx]):
                            oncoming_corridor[idx] = strength
                        else:
                            oncoming_corridor[idx] = -0.5
                    break

        in_corridor = 1.0 if free_degree <= 2 else 0.0
        should_yield = 0.0
        for o in active_others:
            d = abs(o.position.x - ax) + abs(o.position.y - ay)
            if d <= 3:
                if (o.priority, o.id) < (agent.priority, agent.id):
                    should_yield = 1.0
                    break
                should_yield = -1.0
        was_in_conflict = 1.0 if (agent_id in self._last_conflicts or agent_id in self._last_deadlocked) else 0.0
        threat_dist_norm = 1.0 - min(nearest_threat_dist, 6) / 6.0 if nearest_threat is not None else 0.0

        yield_context = np.array(
            [in_corridor, should_yield, was_in_conflict, threat_dist_norm],
            dtype=np.float32,
        )

        obs = np.concatenate(
            [
                self_feats,
                bfs_deltas,
                patch.reshape(-1),
                nearest_feats,
                degree_feat,
                prev_action_vec,
                neighbor_occ,
                oncoming_corridor,
                passing_bay_escape,
                yield_context,
            ]
        )
        return np.clip(obs, -1.0, 1.0).astype(np.float32)

    def build_critic_observation(self, state: SimulationState, agent_id: str) -> np.ndarray:
        """Build the 259-dim CTDE centralized critic observation vector for *agent_id*."""
        local_obs = self.build_observation(state, agent_id)
        total = max(len(state.agents), 1)
        w, h = state.grid_width, state.grid_height
        max_dist = float(max(w + h, 1))

        active = [
            a for a in state.agents if a.position != a.goal and a.status != AgentStatus.COMPLETED
        ]
        completed_frac = (len(state.agents) - len(active)) / float(total)
        stalled_frac = (
            sum(1 for a in active if self._consecutive_stalls.get(a.id, 0) >= 2) / float(max(len(active), 1))
        ) if active else 0.0
        blocked_frac = (
            sum(1 for a in active if a.status in (AgentStatus.WAITING, AgentStatus.BLOCKED))
            / float(max(len(active), 1))
        ) if active else 0.0
        rem_bfs = [min(self.bfs_distance(a) / max_dist, 1.0) for a in active]
        mean_rem_bfs = float(np.mean(rem_bfs)) if rem_bfs else 0.0
        max_rem_bfs = float(np.max(rem_bfs)) if rem_bfs else 0.0

        close_pairs = 0
        total_pairs = max(len(active) * (len(active) - 1) // 2, 1)
        for i in range(len(active)):
            for j in range(i + 1, len(active)):
                d = abs(active[i].position.x - active[j].position.x) + abs(active[i].position.y - active[j].position.y)
                if d <= 2:
                    close_pairs += 1
        proximity_congestion = min(close_pairs / float(total_pairs), 1.0) if len(active) > 1 else 0.0

        walkable = max(w * h - len(self._obstacle_set), 1)
        active_density = min((len(active) / float(walkable)) * 5.0, 1.0)
        rem_steps = max(0.0, (self.max_steps - state.current_step) / float(max(self.max_steps, 1)))

        team_feats = np.array(
            [
                completed_frac,
                stalled_frac,
                blocked_frac,
                mean_rem_bfs,
                max_rem_bfs,
                proximity_congestion,
                active_density,
                rem_steps,
            ],
            dtype=np.float32,
        )
        return np.clip(np.concatenate([local_obs, team_feats]), -1.0, 1.0).astype(np.float32)

    def build_all(self, state: SimulationState) -> dict[str, np.ndarray]:
        return {agent.id: self.build_observation(state, agent.id) for agent in state.agents}

    def build_all_critic(self, state: SimulationState) -> dict[str, np.ndarray]:
        return {agent.id: self.build_critic_observation(state, agent.id) for agent in state.agents}


def build_state_from_environment(env: WarehouseGridEnvironment) -> SimulationState:
    """Convert a ``WarehouseGridEnvironment`` into an independent ``SimulationState``."""
    return SimulationState(
        grid_width=env.grid_width,
        grid_height=env.grid_height,
        agents=[agent.model_copy(deep=True) for agent in env.agents],
        obstacles=[obstacle.model_copy(deep=True) for obstacle in env.obstacles],
        goals=[goal.model_copy(deep=True) for goal in env.goals],
    )


def generate_procedural_state(
    rng: np.random.Generator,
    grid_width: int | None = None,
    grid_height: int | None = None,
    num_agents: int | None = None,
    obstacle_density: float | None = None,
) -> SimulationState:
    """Generate a valid random warehouse layout (corridors, intersections, shelves, or open) with reachability."""
    w = grid_width or int(rng.integers(7, 14))
    h = grid_height or int(rng.integers(7, 14))
    n_agents = num_agents or int(rng.integers(2, 7))
    density = obstacle_density if obstacle_density is not None else float(rng.uniform(0.10, 0.25))

    for _attempt in range(40):
        obstacles: list[Obstacle] = []
        obstacle_set: set[tuple[int, int]] = set()
        template_roll = float(rng.random())

        if template_roll < 0.35 and w >= 7 and h >= 7:
            # Narrow aisle with passing bays
            mid_y = h // 2
            bay_x = int(rng.integers(2, w - 2))
            bay_x2 = int(rng.integers(2, w - 2))
            for x in range(2, w - 2):
                for y in range(1, h - 1):
                    if y == mid_y:
                        continue
                    if x == bay_x and y in (mid_y - 1, mid_y + 1):
                        continue
                    if x == bay_x2 and y == mid_y + 1:
                        continue
                    if rng.random() < 0.80:
                        obstacle_set.add((x, y))
        elif template_roll < 0.60 and w >= 7 and h >= 7:
            # Cross-corridor intersection with corner passing bays
            cx, cy = w // 2, h // 2
            for x in range(w):
                for y in range(h):
                    if x == cx or y == cy:
                        continue
                    if abs(x - cx) == 1 and abs(y - cy) == 1 and ((x < cx and y < cy) or (x > cx and y > cy)):
                        continue
                    if (abs(x - cx) == 1 or abs(y - cy) == 1) and 1 <= x < w - 1 and 1 <= y < h - 1:
                        if rng.random() < 0.85:
                            obstacle_set.add((x, y))
        elif template_roll < 0.80 and w >= 8 and h >= 8:
            # Warehouse shelving blocks
            for x in range(2, w - 2, 2):
                for y in range(1, h - 1):
                    if y == h // 2:
                        continue
                    if rng.random() < 0.72:
                        obstacle_set.add((x, y))
        else:
            for y in range(h):
                for x in range(w):
                    if rng.random() < density:
                        obstacle_set.add((x, y))

        free_cells = [
            (x, y)
            for y in range(h)
            for x in range(w)
            if (x, y) not in obstacle_set
        ]
        if len(free_cells) < n_agents * 2 + 2:
            continue

        for idx, (ox, oy) in enumerate(sorted(obstacle_set)):
            obstacles.append(Obstacle(id=f"proc_obs_{idx}", position=Position(x=ox, y=oy)))

        chosen_indices = rng.choice(len(free_cells), size=n_agents * 2, replace=False)
        starts = [free_cells[int(i)] for i in chosen_indices[:n_agents]]
        goals = [free_cells[int(i)] for i in chosen_indices[n_agents:]]

        agents: list[Agent] = []
        goal_objs: list[Goal] = []
        valid = True
        for i in range(n_agents):
            sx, sy = starts[i]
            gx, gy = goals[i]
            if not a_star(Position(x=sx, y=sy), Position(x=gx, y=gy), w, h, obstacles).success:
                valid = False
                break
            aid = f"robot_{i + 1}"
            agents.append(
                Agent(
                    id=aid,
                    position=Position(x=sx, y=sy),
                    goal=Position(x=gx, y=gy),
                    priority=i + 1,
                )
            )
            goal_objs.append(
                Goal(id=f"goal_{i + 1}", position=Position(x=gx, y=gy), assigned_agent_id=aid)
            )

        if valid:
            return SimulationState(
                grid_width=w,
                grid_height=h,
                agents=agents,
                obstacles=obstacles,
                goals=goal_objs,
            )

    return build_state_from_environment(load_scenario("simple_warehouse"))


class WarehouseRLEnv(gym.Env):
    """Gymnasium-compatible multi-agent warehouse coordination environment.

    Reuses ``SimulationEngine``, ``MultiAgentExecutor``, ``DeadlockDetector``,
    ``SimulationMetrics``, and ``load_scenario`` directly without duplicating
    simulator logic.
    """

    metadata = {"render_modes": ["ansi"], "render_fps": 10}

    def __init__(
        self,
        scenario_name: str = "mixed",
        max_steps: int = 100,
        custom_state: Optional[SimulationState] = None,
        co_agent_policy: Optional[Callable[[SimulationState, str], ActionType]] = None,
        seed: Optional[int] = None,
        render_mode: Optional[str] = None,
    ) -> None:
        super().__init__()
        self.scenario_name = scenario_name
        self.max_steps = max_steps
        self._custom_state = custom_state.model_copy(deep=True) if custom_state is not None else None
        self.co_agent_policy = co_agent_policy
        self.render_mode = render_mode
        self._rng = np.random.default_rng(seed)

        self.observation_space = spaces.Box(
            low=-1.0, high=1.0, shape=(OBS_DIM,), dtype=np.float32
        )
        self.action_space = spaces.Discrete(len(ACTION_LIST))

        self.engine: Optional[SimulationEngine] = None
        self.metrics: SimulationMetrics = SimulationMetrics()
        self.obs_helper = StateObservationHelper(max_steps=max_steps)
        self.active_scenario: str = scenario_name
        self._prev_positions: dict[str, tuple[int, int]] = {}
        self._two_steps_ago_positions: dict[str, tuple[int, int]] = {}
        self._stall_counts: dict[str, int] = {}
        self._completed_bonus_given: set[str] = set()
        self._team_bonus_given: bool = False
        self._last_conflicts: set[str] = set()
        self._last_deadlocked: set[str] = set()
        self._yield_cooldown: dict[str, int] = {}

    def _sample_initial_state(self) -> tuple[str, SimulationState]:
        if self._custom_state is not None:
            return self.scenario_name, self._custom_state.model_copy(deep=True)

        if self.scenario_name == "mixed":
            if self._rng.random() < 0.70:
                weights = np.array([1.0, 3.0, 1.5, 2.5, 2.5, 2.5])
                weights /= weights.sum()
                chosen = str(self._rng.choice(PREDEFINED_SCENARIOS, p=weights))
                return chosen, build_state_from_environment(load_scenario(chosen))
            return "procedural", generate_procedural_state(self._rng)

        if self.scenario_name == "all_maps":
            chosen = str(self._rng.choice(PREDEFINED_SCENARIOS))
            return chosen, build_state_from_environment(load_scenario(chosen))

        if self.scenario_name == "procedural":
            return "procedural", generate_procedural_state(self._rng)

        return self.scenario_name, build_state_from_environment(load_scenario(self.scenario_name))

    def reset(
        self,
        *,
        seed: Optional[int] = None,
        options: Optional[dict[str, Any]] = None,
    ) -> tuple[np.ndarray, dict[str, Any]]:
        super().reset(seed=seed)
        if seed is not None:
            self._rng = np.random.default_rng(seed)

        if options and "scenario_name" in options:
            self.scenario_name = str(options["scenario_name"])

        chosen_name, initial_state = self._sample_initial_state()
        self.active_scenario = chosen_name
        self.metrics = SimulationMetrics()
        self.metrics.total_agents = len(initial_state.agents)
        self.engine = SimulationEngine(initial_state, self.metrics)
        self.engine._grid_width = initial_state.grid_width
        self.engine._grid_height = initial_state.grid_height
        self.obs_helper.reset(self.engine.state, max_steps=self.max_steps)

        self._prev_positions = {
            a.id: (a.position.x, a.position.y) for a in self.engine.state.agents
        }
        self._two_steps_ago_positions = dict(self._prev_positions)
        self._stall_counts = {a.id: 0 for a in self.engine.state.agents}
        self._completed_bonus_given = {
            a.id for a in self.engine.state.agents if a.position == a.goal
        }
        self._team_bonus_given = False
        self._last_conflicts = set()
        self._last_deadlocked = set()
        self._yield_cooldown = {a.id: 0 for a in self.engine.state.agents}

        focal_id = self.engine.state.agents[0].id
        obs = self.obs_helper.build_observation(self.engine.state, focal_id)
        return obs, self._build_info()

    @property
    def state(self) -> SimulationState:
        if self.engine is None:
            raise RuntimeError("Environment must be reset before accessing state")
        return self.engine.state

    def get_all_observations(self) -> dict[str, np.ndarray]:
        return self.obs_helper.build_all(self.state)

    def get_all_critic_observations(self) -> dict[str, np.ndarray]:
        return self.obs_helper.build_all_critic(self.state)

    def get_all_action_masks(self) -> dict[str, np.ndarray]:
        return self.obs_helper.build_all_action_masks(self.state)

    def _default_co_agent_action(self, state: SimulationState, agent: Agent) -> ActionType:
        if agent.position == agent.goal or agent.status == AgentStatus.COMPLETED:
            return ActionType.WAIT
        if self.co_agent_policy is not None:
            return self.co_agent_policy(state, agent.id)
        result = a_star(
            start=agent.position,
            goal=agent.goal,
            grid_width=state.grid_width,
            grid_height=state.grid_height,
            obstacles=state.obstacles,
        )
        if result.success and len(result.path) > 1:
            nxt = result.path[1]
            dx = nxt.x - agent.position.x
            dy = nxt.y - agent.position.y
            if dx == 1:
                return ActionType.MOVE_RIGHT
            if dx == -1:
                return ActionType.MOVE_LEFT
            if dy == 1:
                return ActionType.MOVE_DOWN
            if dy == -1:
                return ActionType.MOVE_UP
        return ActionType.WAIT

    def _build_info(self, diagnostics: dict[str, set[str]] | None = None) -> dict[str, Any]:
        state = self.state
        completed = sum(1 for a in state.agents if a.position == a.goal)
        total = len(state.agents)
        return {
            "scenario": self.active_scenario,
            "current_step": state.current_step,
            "completed_agents": completed,
            "total_agents": total,
            "completion_rate": round((completed / total * 100.0) if total else 0.0, 2),
            "collisions_prevented": self.metrics.collisions_prevented,
            "deadlocks_detected": self.metrics.deadlocks_detected,
            "deadlock_incidents": self.metrics.deadlock_incidents,
            "deadlock_steps": self.metrics.deadlock_steps,
            "recovery_attempts": self.metrics.deadlock_recovery_attempts,
            "successful_recoveries": self.metrics.successful_recoveries,
            "waiting_steps": self.metrics.waiting_steps,
            "total_path_length": self.metrics.total_path_length,
            "conflicts": sorted(diagnostics["conflicts"]) if diagnostics else [],
            "deadlocked_agents": sorted(diagnostics["deadlocked_agents"]) if diagnostics else [],
        }

    def step_multi(
        self, actions: dict[str, int] | list[int]
    ) -> tuple[dict[str, np.ndarray], dict[str, float], bool, bool, dict[str, Any]]:
        """Execute simultaneous discrete actions for all agents via the real simulator."""
        if self.engine is None:
            raise RuntimeError("Environment must be reset before stepping")

        state = self.state
        if isinstance(actions, list):
            action_indices = {
                agent.id: int(actions[i]) for i, agent in enumerate(state.agents)
            }
        else:
            action_indices = {k: int(v) for k, v in actions.items()}

        obstacle_set = self.obs_helper._obstacle_set
        w, h = state.grid_width, state.grid_height

        # Track pre-step state and congestion/yield context for reward shaping
        pre_bfs = {a.id: self.obs_helper.bfs_distance(a) for a in state.agents}
        pre_pos = {a.id: (a.position.x, a.position.y) for a in state.agents}
        already_completed = {
            a.id for a in state.agents if a.position == a.goal or a.status == AgentStatus.COMPLETED
        }
        active_agents_pre = [a for a in state.agents if a.id not in already_completed]

        nearby_hp_threat: dict[str, Optional[Agent]] = {}
        pre_threat_dist: dict[str, int] = {}
        for agent in active_agents_pre:
            best_other: Optional[Agent] = None
            best_d = 999
            for other in active_agents_pre:
                if other.id == agent.id:
                    continue
                d = abs(other.position.x - agent.position.x) + abs(other.position.y - agent.position.y)
                if d <= 3 and (other.priority, other.id) < (agent.priority, agent.id) and d < best_d:
                    best_other = other
                    best_d = d
            nearby_hp_threat[agent.id] = best_other
            pre_threat_dist[agent.id] = best_d

        invalid_moves: set[str] = set()
        sim_actions: list[Action] = []
        recorded_indices: dict[str, int] = {}

        for agent in state.agents:
            if agent.id in already_completed:
                act_idx = ACTION_TO_INDEX[ActionType.WAIT]
            else:
                act_idx = action_indices.get(agent.id, ACTION_TO_INDEX[ActionType.WAIT])
                if not 0 <= act_idx < len(ACTION_LIST):
                    raise ValueError(f"Invalid action index {act_idx} for agent '{agent.id}'")
            action_type = ACTION_LIST[act_idx]
            recorded_indices[agent.id] = act_idx
            dx, dy = MultiAgentExecutor.MOVEMENTS[action_type]
            nx, ny = agent.position.x + dx, agent.position.y + dy
            if action_type != ActionType.WAIT:
                if not (0 <= nx < w and 0 <= ny < h) or (nx, ny) in obstacle_set:
                    invalid_moves.add(agent.id)
            sim_actions.append(Action(agent_id=agent.id, action_type=action_type))

        before_positions = {a.id: a.position for a in state.agents}
        new_state, diagnostics = MultiAgentExecutor.execute_policy_step(
            state,
            sim_actions,
            w,
            h,
            metrics=self.metrics,
        )
        new_state.current_step = state.current_step + 1
        new_state.is_running = True
        self.engine.state = new_state

        moved = sum(
            abs(a.position.x - before_positions[a.id].x)
            + abs(a.position.y - before_positions[a.id].y)
            for a in new_state.agents
        )
        self.metrics.add_path_length(float(moved))

        agents_by_id = {a.id: a for a in new_state.agents}
        for agent in new_state.agents:
            if agent.position == agent.goal:
                agent.status = AgentStatus.COMPLETED
        for goal in new_state.goals:
            assigned = agents_by_id.get(goal.assigned_agent_id)
            goal.is_completed = bool(
                assigned and assigned.position == assigned.goal and goal.position == assigned.goal
            )
        self.metrics.completed_agents = sum(
            1 for a in new_state.agents if a.status == AgentStatus.COMPLETED
        )

        conflicts = diagnostics["conflicts"]
        deadlocked = diagnostics["deadlocked_agents"]
        self.obs_helper.record_actions(
            recorded_indices,
            new_state,
            conflicts=conflicts,
            deadlocked=deadlocked,
        )

        deadlock_resolved = bool(self._last_deadlocked) and (
            not deadlocked or len(deadlocked) < len(self._last_deadlocked)
        )

        rewards: dict[str, float] = {}
        all_completed = self.metrics.completed_agents == len(new_state.agents)

        for agent in new_state.agents:
            aid = agent.id
            if aid in already_completed:
                rewards[aid] = 0.0
                continue

            r = -0.04
            cur_pos = (agent.position.x, agent.position.y)
            post_bfs = self.obs_helper.bfs_distance(agent)
            delta_bfs = float(pre_bfs[aid] - post_bfs)
            act_type = ACTION_LIST[recorded_indices[aid]]
            is_oscillating = (
                cur_pos != pre_pos[aid]
                and cur_pos == self._two_steps_ago_positions.get(aid)
            )
            hp_threat = nearby_hp_threat.get(aid)
            in_yield_context = (
                (aid in self._last_deadlocked)
                or (aid in self._last_conflicts)
                or (hp_threat is not None)
            )
            self._yield_cooldown[aid] = max(0, self._yield_cooldown.get(aid, 0) - 1)

            if delta_bfs > 0:
                r += 0.45 * delta_bfs
            elif delta_bfs < 0:
                yielded_safely = False
                if in_yield_context and aid not in conflicts and not is_oscillating:
                    if hp_threat is not None:
                        t_pre = self.obs_helper.bfs_distance(hp_threat, pre_pos[aid])
                        t_cur = self.obs_helper.bfs_distance(hp_threat, cur_pos)
                        new_threat_obj = agents_by_id.get(hp_threat.id)
                        new_d = (
                            abs(new_threat_obj.position.x - cur_pos[0])
                            + abs(new_threat_obj.position.y - cur_pos[1])
                            if new_threat_obj
                            else pre_threat_dist[aid]
                        )
                        if t_cur >= t_pre or new_d > pre_threat_dist[aid]:
                            yielded_safely = True
                    elif aid in self._last_deadlocked:
                        yielded_safely = True

                if yielded_safely and self._yield_cooldown.get(aid, 0) == 0:
                    r += 0.15
                    self._yield_cooldown[aid] = 3
                elif not yielded_safely:
                    r += 0.45 * delta_bfs

            if act_type == ActionType.WAIT and aid not in conflicts:
                # Allow low-cost waiting when yielding off-path for a nearby higher-priority agent
                waiting_for_hp = False
                if hp_threat is not None:
                    t_here = self.obs_helper.bfs_distance(hp_threat, cur_pos)
                    t_threat = self.obs_helper.bfs_distance(hp_threat)
                    if t_here >= t_threat:
                        waiting_for_hp = True
                if not waiting_for_hp:
                    r -= 0.15

            if aid in invalid_moves:
                r -= 0.35

            if aid in conflicts:
                r -= 0.65

            if aid in deadlocked:
                r -= 0.85
            elif deadlock_resolved and cur_pos != pre_pos[aid] and aid not in conflicts and not is_oscillating:
                if aid in self._last_deadlocked or hp_threat is not None:
                    r += 1.0

            if cur_pos == pre_pos[aid]:
                self._stall_counts[aid] = self._stall_counts.get(aid, 0) + 1
                if self._stall_counts[aid] >= 4:
                    r -= 0.25
            else:
                self._stall_counts[aid] = 0
                if is_oscillating:
                    r -= 0.25

            if agent.position == agent.goal and aid not in self._completed_bonus_given:
                self._completed_bonus_given.add(aid)
                r += 12.0

            if all_completed and not self._team_bonus_given:
                r += 6.0 + 0.04 * float(max(0, self.max_steps - new_state.current_step))

            rewards[aid] = float(r)

        if all_completed:
            self._team_bonus_given = True
            new_state.is_finished = True
            new_state.is_running = False
            self.metrics.mark_complete("all_agents_completed")

        truncated = (not all_completed) and (new_state.current_step >= self.max_steps)
        if truncated:
            new_state.is_finished = True
            new_state.is_running = False
            self.metrics.mark_complete("max_steps_reached")

        self._last_conflicts = set(conflicts)
        self._last_deadlocked = set(deadlocked)
        self._two_steps_ago_positions = dict(self._prev_positions)
        self._prev_positions = {
            a.id: (a.position.x, a.position.y) for a in new_state.agents
        }

        obs_dict = self.obs_helper.build_all(new_state)
        return obs_dict, rewards, all_completed, truncated, self._build_info(diagnostics)

    def step(self, action: int) -> tuple[np.ndarray, float, bool, bool, dict[str, Any]]:
        """Standard single-agent Gymnasium step controlling agent 0."""
        state = self.state
        focal = state.agents[0]
        actions_map: dict[str, int] = {focal.id: int(action)}
        for agent in state.agents[1:]:
            act_type = self._default_co_agent_action(state, agent)
            actions_map[agent.id] = ACTION_TO_INDEX[act_type]

        obs_dict, rewards, terminated, truncated, info = self.step_multi(actions_map)
        return obs_dict[focal.id], rewards[focal.id], terminated, truncated, info

    def render(self) -> Optional[str]:
        if self.engine is None:
            return None
        state = self.state
        grid = [["." for _ in range(state.grid_width)] for _ in range(state.grid_height)]
        for obs in state.obstacles:
            grid[obs.position.y][obs.position.x] = "#"
        for goal in state.goals:
            grid[goal.position.y][goal.position.x] = "G"
        for idx, agent in enumerate(state.agents):
            grid[agent.position.y][agent.position.x] = str(idx + 1)
        rendered = "\n".join(" ".join(row) for row in grid)
        if self.render_mode == "ansi":
            return rendered
        return None
