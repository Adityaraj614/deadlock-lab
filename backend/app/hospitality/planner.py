from __future__ import annotations

import heapq
from typing import Iterable

from app.algorithms.reservation_table import ReservationTable
from app.models.position import Position

GridCoord = tuple[int, int]

DIRECTIONS: tuple[GridCoord, ...] = (
    (0, -1),  # Up
    (1, 0),   # Right
    (0, 1),   # Down
    (-1, 0),  # Left
)


def manhattan(a: GridCoord, b: GridCoord) -> int:
    """Compute Manhattan grid distance between two integer coordinates."""
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def find_space_time_path(
    start: GridCoord,
    goal: GridCoord,
    grid_width: int,
    grid_height: int,
    hard_obstacles: set[GridCoord],
    soft_blocked: set[GridCoord] | None = None,
    reservation_table: ReservationTable | None = None,
    start_step: int = 0,
    agent_id: str | None = None,
    allow_wait: bool = True,
    max_time_horizon: int = 48,
) -> list[GridCoord] | None:
    """Space-time A* pathfinder over (x, y, t) supporting WAIT moves and reservations.

    Uses ``node.t`` (actual elapsed timesteps), never ``node.g``, when querying
    the space-time ``ReservationTable`` so path penalties cannot desynchronize
    reservation timestamps.
    """
    if start == goal:
        return [start]

    if not (0 <= start[0] < grid_width and 0 <= start[1] < grid_height):
        return None
    if not (0 <= goal[0] < grid_width and 0 <= goal[1] < grid_height):
        return None
    if goal in hard_obstacles:
        return None

    soft_set = soft_blocked or set()
    use_space_time = reservation_table is not None or allow_wait

    # Heuristic + counter ensures deterministic tie-breaking across platforms.
    counter = 0
    open_heap: list[tuple[int, int, int, int, int, int]] = []
    # Tuple: (f, g, t, counter, x, y)
    heapq.heappush(open_heap, (manhattan(start, goal), 0, 0, counter, start[0], start[1]))

    came_from: dict[tuple[int, int, int], tuple[int, int, int]] = {}
    best_g: dict[tuple[int, int, int], int] = {(start[0], start[1], 0): 0}
    closed: set[tuple[int, int, int]] = set()

    # Cap search depth when using (x, y, t) so unreachable goals cannot loop.
    spatial_limit = grid_width * grid_height
    t_limit = max_time_horizon if use_space_time else spatial_limit

    while open_heap:
        _, g, t, _, cx, cy = heapq.heappop(open_heap)
        state_key = (cx, cy, t) if use_space_time else (cx, cy, 0)

        if state_key in closed:
            continue
        closed.add(state_key)

        if (cx, cy) == goal:
            path: list[GridCoord] = [(cx, cy)]
            trace = state_key
            while trace in came_from:
                trace = came_from[trace]
                path.append((trace[0], trace[1]))
            path.reverse()
            return path

        if t >= t_limit:
            continue

        next_t = t + 1
        abs_t = start_step + t
        abs_next_t = start_step + next_t

        candidates: list[tuple[int, int, int]] = []
        for dx, dy in DIRECTIONS:
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < grid_width and 0 <= ny < grid_height:
                candidates.append((nx, ny, 1))
        if allow_wait:
            # Slightly higher step cost for waiting in place so moving is preferred
            # when free, while still allowing short waits to let higher-priority agents pass.
            candidates.append((cx, cy, 2))

        for nx, ny, base_cost in candidates:
            n_pos = (nx, ny)
            if n_pos in hard_obstacles:
                continue

            # If a stationary/soft-blocked agent sits on an intermediate cell, penalize
            # heavily for the first few timesteps so detours are taken whenever possible.
            penalty = 0
            if n_pos in soft_set and n_pos != goal and t <= 8:
                penalty += 12

            if reservation_table is not None:
                pos_obj = Position(x=nx, y=ny)
                from_obj = Position(x=cx, y=cy)
                v_owner = reservation_table._vertex_reservations.get(
                    _vertex_key(nx, ny, abs_next_t)
                )
                if v_owner and v_owner != agent_id:
                    continue

                if n_pos != (cx, cy):
                    edge_conflict = reservation_table.check_edge_conflict(
                        from_obj, pos_obj, abs_t, agent_id or ""
                    )
                    swap_conflict = reservation_table.check_edge_conflict(
                        pos_obj, from_obj, abs_t, agent_id or ""
                    )
                    if edge_conflict or swap_conflict:
                        continue

            tentative_g = g + base_cost + penalty
            next_state_key = (nx, ny, next_t) if use_space_time else (nx, ny, 0)
            if next_state_key in closed:
                continue

            if tentative_g < best_g.get(next_state_key, 10**9):
                best_g[next_state_key] = tentative_g
                came_from[next_state_key] = state_key
                counter += 1
                f_score = tentative_g + manhattan(n_pos, goal)
                heapq.heappush(open_heap, (f_score, tentative_g, next_t, counter, nx, ny))

    return None


def _vertex_key(x: int, y: int, time: int):
    from app.algorithms.reservation_table import VertexKey

    return VertexKey(x=x, y=y, time=time)


def reserve_path(
    reservation_table: ReservationTable,
    agent_id: str,
    path: Iterable[GridCoord],
    start_step: int,
    horizon: int = 8,
) -> None:
    """Reserve vertices and edges along a planned space-time path."""
    pts = list(path)
    if not pts:
        return
    limit = min(len(pts) - 1, horizon)
    for i in range(limit):
        fx, fy = pts[i]
        tx, ty = pts[i + 1]
        t = start_step + i
        reservation_table.reserve_vertex(Position(x=tx, y=ty), t + 1, agent_id)
        if (fx, fy) != (tx, ty):
            reservation_table.reserve_edge(
                Position(x=fx, y=fy),
                Position(x=tx, y=ty),
                t,
                agent_id,
            )


def detect_wait_for_cycles(
    agent_positions: dict[str, GridCoord],
    proposals: dict[str, GridCoord],
    *,
    stationary_blockers: set[str] | None = None,
    include_shared_destinations: bool = False,
    shared_destination_contenders: set[str] | None = None,
) -> tuple[list[str], list[tuple[str, str]]]:
    """Detect directed wait-for cycles and edges.

    Returns ``(cycle_agent_ids, wait_for_edges)`` where ``wait_for_edges`` lists
    ``(waiting_agent_id, blocking_agent_id)`` pairs.
    """
    pos_to_agent: dict[GridCoord, str] = {pos: aid for aid, pos in agent_positions.items()}
    blocked_stationary = stationary_blockers or set()

    graph: dict[str, set[str]] = {}
    edges: list[tuple[str, str]] = []

    for aid, prop in proposals.items():
        cur = agent_positions.get(aid)
        if cur is None or prop == cur:
            continue
        occupant = pos_to_agent.get(prop)
        if occupant and occupant != aid:
            # An active agent waiting on an idle/serving stationary agent is NOT a cycle
            # unless that occupant is itself in a wait chain. Still, exclude pure idle
            # cells from shared-destination cycle forging unless they wait on someone.
            if occupant in blocked_stationary and proposals.get(occupant) == agent_positions.get(occupant):
                continue
            graph.setdefault(aid, set()).add(occupant)
            edges.append((aid, occupant))

    if include_shared_destinations:
        dest_groups: dict[GridCoord, list[str]] = {}
        for aid, prop in proposals.items():
            cur = agent_positions.get(aid)
            if cur is None or prop == cur:
                continue
            if shared_destination_contenders is not None and aid not in shared_destination_contenders:
                continue
            dest_groups.setdefault(prop, []).append(aid)

        for contenders in dest_groups.values():
            if len(contenders) > 1:
                for aid in contenders:
                    for other in contenders:
                        if aid != other:
                            graph.setdefault(aid, set()).add(other)
                            edges.append((aid, other))

    # Find all nodes belonging to directed cycles (DFS with recursion stack).
    visited: set[str] = set()
    in_stack: set[str] = set()
    cycle_nodes: set[str] = set()

    def dfs(node: str, path: list[str]) -> None:
        visited.add(node)
        in_stack.add(node)
        path.append(node)
        for nxt in sorted(graph.get(node, ())):
            if nxt not in visited:
                dfs(nxt, path)
            elif nxt in in_stack:
                idx = path.index(nxt)
                cycle_nodes.update(path[idx:])
        path.pop()
        in_stack.remove(node)

    for node in sorted(graph):
        if node not in visited:
            dfs(node, [])

    return sorted(cycle_nodes), edges
