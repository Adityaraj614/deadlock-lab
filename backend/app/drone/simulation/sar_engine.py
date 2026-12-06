"""Deterministic Search & Rescue simulation engine for Drone Lab."""

from __future__ import annotations

import heapq
import math
import random
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _dist_2d(ax: float, az: float, bx: float, bz: float) -> float:
    return math.hypot(bx - ax, bz - az)


def _dist_3d(a: dict[str, float], b: dict[str, float]) -> float:
    return math.sqrt((b["x"] - a["x"]) ** 2 + (b["y"] - a["y"]) ** 2 + (b["z"] - a["z"]) ** 2)


def _is_traversable_object(obj: dict[str, Any]) -> bool:
    category = str(obj.get("category") or "").lower()
    obj_type = str(obj.get("type") or "").lower()
    if category == "spawn":
        return False
    if category == "restricted" or "no-fly" in obj_type or "restricted" in obj_type:
        return True  # Blocked! (not traversable)
    if obj.get("visible") is False:
        return False
    road_keywords = ("road", "path", "sidewalk", "crosswalk", "pavement", "curb", "lane")
    if any(kw in obj_type for kw in road_keywords):
        return False
    return True


def _extract_blocked_boxes(
    environment: dict[str, Any],
    flight_altitude: float,
) -> tuple[list[tuple[float, float, float, float]], float]:
    """Compute XZ bounding boxes of obstacles/restricted zones blocking ``flight_altitude``."""
    boxes: list[tuple[float, float, float, float]] = []
    max_obstacle_top = 0.0
    for obj in environment.get("objects", []):
        if not isinstance(obj, dict) or not _is_traversable_object(obj):
            continue
        category = str(obj.get("category") or "").lower()
        obj_type = str(obj.get("type") or "").lower()
        is_restricted = category == "restricted" or "no-fly" in obj_type or "restricted" in obj_type

        pos = obj.get("position") or {}
        dims = obj.get("dimensions") or {"width": 4.0, "height": 4.0, "depth": 4.0}
        scale = obj.get("scale") or {"x": 1.0, "y": 1.0, "z": 1.0}
        rot = obj.get("rotation") or {"x": 0.0, "y": 0.0, "z": 0.0}

        px = float(pos.get("x", 0.0))
        py = float(pos.get("y", 0.0))
        pz = float(pos.get("z", 0.0))
        w = abs(float(dims.get("width", 4.0)) * float(scale.get("x", 1.0)))
        h = abs(float(dims.get("height", 4.0)) * float(scale.get("y", 1.0)))
        d = abs(float(dims.get("depth", 4.0)) * float(scale.get("z", 1.0)))

        top_y = h if obj.get("assetId") else (py + h / 2.0)
        if not is_restricted:
            max_obstacle_top = max(max_obstacle_top, top_y)
            if flight_altitude > top_y + 1.5:
                continue

        yaw = float(rot.get("y", 0.0))
        cos_y = abs(math.cos(yaw))
        sin_y = abs(math.sin(yaw))
        eff_w = w * cos_y + d * sin_y
        eff_d = w * sin_y + d * cos_y
        margin = 1.5
        boxes.append((
            px - eff_w / 2.0 - margin,
            px + eff_w / 2.0 + margin,
            pz - eff_d / 2.0 - margin,
            pz + eff_d / 2.0 + margin,
        ))
    return boxes, max_obstacle_top


class NavigationGrid:
    """2D occupancy grid and smoothed A* pathfinder in environment XZ coordinates."""

    def __init__(self, width: float, depth: float, blocked_boxes: list[tuple[float, float, float, float]]):
        self.width = max(10.0, float(width))
        self.depth = max(10.0, float(depth))
        self.half_w = self.width / 2.0
        self.half_d = self.depth / 2.0
        self.cell_size = max(2.0, min(4.0, max(self.width, self.depth) / 55.0))
        self.cols = max(5, int(math.ceil(self.width / self.cell_size)))
        self.rows = max(5, int(math.ceil(self.depth / self.cell_size)))
        self.blocked_boxes = blocked_boxes
        self.blocked: set[tuple[int, int]] = set()
        self._build_grid()

    def _build_grid(self) -> None:
        if not self.blocked_boxes:
            return
        for r in range(self.rows):
            cz = -self.half_d + (r + 0.5) * self.cell_size
            for c in range(self.cols):
                cx = -self.half_w + (c + 0.5) * self.cell_size
                for min_x, max_x, min_z, max_z in self.blocked_boxes:
                    if min_x <= cx <= max_x and min_z <= cz <= max_z:
                        self.blocked.add((c, r))
                        break

    def is_point_blocked(self, x: float, z: float) -> bool:
        for min_x, max_x, min_z, max_z in self.blocked_boxes:
            if min_x <= x <= max_x and min_z <= z <= max_z:
                return True
        return False

    def world_to_cell(self, x: float, z: float) -> tuple[int, int]:
        c = max(0, min(self.cols - 1, int((x + self.half_w) / self.cell_size)))
        r = max(0, min(self.rows - 1, int((z + self.half_d) / self.cell_size)))
        return c, r

    def cell_to_world(self, c: int, r: int) -> tuple[float, float]:
        x = -self.half_w + (c + 0.5) * self.cell_size
        z = -self.half_d + (r + 0.5) * self.cell_size
        return max(-self.half_w + 1.0, min(self.half_w - 1.0, x)), max(-self.half_d + 1.0, min(self.half_d - 1.0, z))

    def _nearest_free_cell(self, start: tuple[int, int]) -> tuple[int, int]:
        if start not in self.blocked:
            return start
        for radius in range(1, max(self.cols, self.rows)):
            best: tuple[int, int] | None = None
            best_dist = float("inf")
            for dr in range(-radius, radius + 1):
                for dc in range(-radius, radius + 1):
                    if abs(dr) != radius and abs(dc) != radius:
                        continue
                    nc, nr = start[0] + dc, start[1] + dr
                    if 0 <= nc < self.cols and 0 <= nr < self.rows and (nc, nr) not in self.blocked:
                        dist = dc * dc + dr * dr
                        if dist < best_dist:
                            best_dist = dist
                            best = (nc, nr)
            if best is not None:
                return best
        return start

    def _has_line_of_sight(self, ax: float, az: float, bx: float, bz: float) -> bool:
        dist = _dist_2d(ax, az, bx, bz)
        steps = max(2, int(math.ceil(dist / (self.cell_size * 0.45))))
        for i in range(1, steps):
            t = i / steps
            px = ax + (bx - ax) * t
            pz = az + (bz - az) * t
            if self.is_point_blocked(px, pz):
                return False
        return True

    def find_path(self, start_x: float, start_z: float, goal_x: float, goal_z: float) -> list[tuple[float, float]]:
        if self._has_line_of_sight(start_x, start_z, goal_x, goal_z):
            return [(goal_x, goal_z)]

        start_cell = self._nearest_free_cell(self.world_to_cell(start_x, start_z))
        goal_cell = self._nearest_free_cell(self.world_to_cell(goal_x, goal_z))

        open_heap: list[tuple[float, int, tuple[int, int]]] = []
        counter = 0
        heapq.heappush(open_heap, (0.0, counter, start_cell))
        came_from: dict[tuple[int, int], tuple[int, int]] = {}
        g_score: dict[tuple[int, int], float] = {start_cell: 0.0}
        closed: set[tuple[int, int]] = set()

        neighbors = [
            (1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
            (1, 1, 1.4142), (1, -1, 1.4142), (-1, 1, 1.4142), (-1, -1, 1.4142),
        ]

        found = False
        while open_heap:
            _, _, current = heapq.heappop(open_heap)
            if current == goal_cell:
                found = True
                break
            if current in closed:
                continue
            closed.add(current)

            for dc, dr, cost in neighbors:
                nc, nr = current[0] + dc, current[1] + dr
                if not (0 <= nc < self.cols and 0 <= nr < self.rows):
                    continue
                if (nc, nr) in self.blocked:
                    continue
                if dc != 0 and dr != 0:
                    if (current[0] + dc, current[1]) in self.blocked or (current[0], current[1] + dr) in self.blocked:
                        continue
                tentative = g_score[current] + cost
                nxt = (nc, nr)
                if tentative < g_score.get(nxt, float("inf")):
                    came_from[nxt] = current
                    g_score[nxt] = tentative
                    h = math.hypot(goal_cell[0] - nc, goal_cell[1] - nr)
                    counter += 1
                    heapq.heappush(open_heap, (tentative + h, counter, nxt))

        if not found:
            return [(goal_x, goal_z)]

        raw_cells: list[tuple[int, int]] = []
        curr = goal_cell
        while curr != start_cell:
            raw_cells.append(curr)
            curr = came_from[curr]
        raw_cells.reverse()

        world_pts = [self.cell_to_world(c, r) for c, r in raw_cells]
        if world_pts:
            world_pts[-1] = (goal_x, goal_z)
        else:
            world_pts = [(goal_x, goal_z)]

        # Smooth path with greedy line-of-sight pruning
        smoothed: list[tuple[float, float]] = []
        anchor = (start_x, start_z)
        idx = 0
        while idx < len(world_pts):
            far = idx
            for j in range(len(world_pts) - 1, idx, -1):
                if self._has_line_of_sight(anchor[0], anchor[1], world_pts[j][0], world_pts[j][1]):
                    far = j
                    break
            smoothed.append(world_pts[far])
            anchor = world_pts[far]
            idx = far + 1
        return smoothed


@dataclass
class _Waypoint:
    x: float
    y: float
    z: float
    kind: str  # "transit", "sweep", "return"
    zone_id: str | None = None
    sweep_index: int = 0
    sweep_total: int = 1


@dataclass
class _DroneRuntime:
    id: str
    role: str
    start_position: dict[str, float]
    position: dict[str, float]
    heading: float = 0.0
    state: str = "idle"
    assigned_zone_id: str | None = None
    assigned_zone_name: str | None = None
    progress: float = 0.0
    distance_travelled: float = 0.0
    zones_completed: int = 0
    targets_found: int = 0
    zone_queue: list[str] = field(default_factory=list)
    waypoints: list[_Waypoint] = field(default_factory=list)
    trail: list[dict[str, float]] = field(default_factory=list)
    _trail_accum: float = 0.0


@dataclass
class _ZoneRuntime:
    id: str
    name: str
    position: dict[str, float]
    width: float
    depth: float
    priority: int
    assigned_drone_id: str
    enabled: bool
    status: str = "pending"
    progress: float = 0.0
    sweep_points: list[tuple[float, float]] = field(default_factory=list)


class SearchAndRescueSimulation:
    """Self-contained deterministic Search & Rescue simulation."""

    def __init__(self, mission: dict[str, Any], environment: dict[str, Any]):
        self.mission = mission
        self.environment = environment
        self.mission_id: str = mission["id"]
        self.mission_name: str = mission["name"]
        self.settings = dict(mission.get("settings") or {})

        ground = environment.get("ground") or {"width": 100.0, "depth": 100.0, "maxAltitude": 120.0}
        self.ground_w = float(ground.get("width", 100.0))
        self.ground_d = float(ground.get("depth", 100.0))
        self.max_alt = float(ground.get("maxAltitude", 120.0))

        self.flight_altitude = min(float(self.settings.get("flightAltitude", 10.0)), self.max_alt)
        self.cruise_speed = max(0.5, float(self.settings.get("cruiseSpeed", 6.0)))
        self.search_speed = max(0.5, float(self.settings.get("searchSpeed", 3.5)))
        self.min_separation = max(1.0, float(self.settings.get("minSeparation", 3.0)))
        self.seed = int(self.settings.get("seed", 42))
        self.target_count = max(1, int(self.settings.get("targetCount", 2)))
        self.return_home = bool(self.settings.get("returnHomeOnComplete", True))

        blocked_boxes, max_obs_top = _extract_blocked_boxes(environment, self.flight_altitude)
        self.nav_grid = NavigationGrid(self.ground_w, self.ground_d, blocked_boxes)
        self.navigation_note = (
            f"2D A* grid navigation ({self.nav_grid.cols}x{self.nav_grid.rows}, "
            f"{len(blocked_boxes)} obstacle/no-fly clearances at {self.flight_altitude:g}m altitude; "
            f"max scene obstacle top {max_obs_top:g}m)."
        )

        self.status: str = "ready"
        self.elapsed_time: float = 0.0
        self.step_count: int = 0
        self.error_message: str | None = None
        self.completed_at: str | None = None
        self.events: list[dict[str, Any]] = []

        self.zones: dict[str, _ZoneRuntime] = {}
        self.zone_order: list[str] = []
        self.drones: dict[str, _DroneRuntime] = {}
        self.drone_order: list[str] = []
        self.targets: list[dict[str, Any]] = []

        self._initialize_entities()

    def _generate_sweep_points(self, zone: _ZoneRuntime) -> list[tuple[float, float]]:
        zx = zone.position["x"]
        zz = zone.position["z"]
        margin_x = min(2.0, zone.width * 0.15)
        margin_z = min(2.0, zone.depth * 0.15)
        min_x = max(-self.ground_w / 2.0 + 1.0, zx - zone.width / 2.0 + margin_x)
        max_x = min(self.ground_w / 2.0 - 1.0, zx + zone.width / 2.0 - margin_x)
        min_z = max(-self.ground_d / 2.0 + 1.0, zz - zone.depth / 2.0 + margin_z)
        max_z = min(self.ground_d / 2.0 - 1.0, zz + zone.depth / 2.0 - margin_z)
        if min_x >= max_x:
            min_x, max_x = zx, zx
        if min_z >= max_z:
            min_z, max_z = zz, zz

        lanes = max(3, min(6, int(round(max(zone.depth, 6.0) / 5.0))))
        points: list[tuple[float, float]] = []
        for lane in range(lanes):
            t = lane / max(1, lanes - 1)
            z = min_z + (max_z - min_z) * t
            row = [(min_x, z), ((min_x + max_x) / 2.0, z), (max_x, z)]
            if lane % 2 == 1:
                row.reverse()
            for px, pz in row:
                if not self.nav_grid.is_point_blocked(px, pz):
                    points.append((round(px, 2), round(pz, 2)))
        if not points:
            points = [(round(zx, 2), round(zz, 2))]
        return points

    def _initialize_entities(self) -> None:
        # Zones
        for raw in self.mission.get("zones", []):
            zpos = raw.get("position") or {}
            enabled = bool(raw.get("enabled", True))
            zone = _ZoneRuntime(
                id=raw["id"],
                name=raw["name"],
                position={"x": float(zpos.get("x", 0.0)), "y": 0.0, "z": float(zpos.get("z", 0.0))},
                width=float(raw.get("width", 18.0)),
                depth=float(raw.get("depth", 14.0)),
                priority=int(raw.get("priority", 3)),
                assigned_drone_id=str(raw.get("assignedDroneId") or ""),
                enabled=enabled,
                status="pending" if enabled else "disabled",
                progress=0.0,
            )
            if enabled:
                zone.sweep_points = self._generate_sweep_points(zone)
            self.zones[zone.id] = zone
            self.zone_order.append(zone.id)

        # Drones
        for raw in self.mission.get("drones", []):
            spos = raw.get("startPosition") or {}
            start = {
                "x": float(spos.get("x", 0.0)),
                "y": float(spos.get("y", self.flight_altitude)),
                "z": float(spos.get("z", 0.0)),
            }
            drone = _DroneRuntime(
                id=raw["id"],
                role=raw.get("role", "Search Support"),
                start_position=dict(start),
                position=dict(start),
                state="idle",
                trail=[dict(start)],
            )
            self.drones[drone.id] = drone
            self.drone_order.append(drone.id)

        # Assign enabled zones to drones sorted by descending priority
        enabled_zones = [self.zones[zid] for zid in self.zone_order if self.zones[zid].enabled]
        for drone_id in self.drone_order:
            assigned = [z for z in enabled_zones if z.assigned_drone_id == drone_id]
            assigned.sort(key=lambda z: (-z.priority, self.zone_order.index(z.id)))
            self.drones[drone_id].zone_queue = [z.id for z in assigned]

        # Seeded deterministic target placement inside enabled zones
        rng = random.Random(self.seed)
        if enabled_zones:
            weighted_zones = sorted(enabled_zones, key=lambda z: (-z.priority, z.id))
            for idx in range(self.target_count):
                zone = weighted_zones[idx % len(weighted_zones)]
                tx, tz = zone.position["x"], zone.position["z"]
                for _ in range(12):
                    cand_x = zone.position["x"] + rng.uniform(-zone.width * 0.35, zone.width * 0.35)
                    cand_z = zone.position["z"] + rng.uniform(-zone.depth * 0.35, zone.depth * 0.35)
                    cand_x = max(-self.ground_w / 2.0 + 1.5, min(self.ground_w / 2.0 - 1.5, cand_x))
                    cand_z = max(-self.ground_d / 2.0 + 1.5, min(self.ground_d / 2.0 - 1.5, cand_z))
                    if not self.nav_grid.is_point_blocked(cand_x, cand_z):
                        tx, tz = cand_x, cand_z
                        break
                self.targets.append(
                    {
                        "id": f"TGT-{idx + 1:02d}",
                        "label": f"Target {idx + 1}",
                        "zoneId": zone.id,
                        "position": {"x": round(tx, 2), "y": 0.0, "z": round(tz, 2)},
                        "detected": False,
                        "detectedBy": None,
                        "detectedAt": None,
                    }
                )

    def _plan_next_task(self, drone: _DroneRuntime) -> None:
        while drone.zone_queue:
            next_zid = drone.zone_queue[0]
            zone = self.zones.get(next_zid)
            if zone is None or not zone.enabled or zone.status == "completed":
                drone.zone_queue.pop(0)
                continue
            drone.assigned_zone_id = zone.id
            drone.assigned_zone_name = zone.name
            zone.status = "active"
            entry_x, entry_z = zone.sweep_points[0]
            transit = self.nav_grid.find_path(drone.position["x"], drone.position["z"], entry_x, entry_z)
            waypoints: list[_Waypoint] = []
            for wx, wz in transit:
                waypoints.append(_Waypoint(x=wx, y=self.flight_altitude, z=wz, kind="transit", zone_id=zone.id))
            total_sweep = len(zone.sweep_points)
            for idx, (sx, sz) in enumerate(zone.sweep_points):
                waypoints.append(
                    _Waypoint(
                        x=sx,
                        y=self.flight_altitude,
                        z=sz,
                        kind="sweep",
                        zone_id=zone.id,
                        sweep_index=idx + 1,
                        sweep_total=total_sweep,
                    )
                )
            drone.waypoints = waypoints
            drone.state = "moving"
            return

        # No more zones to search
        drone.assigned_zone_id = None
        drone.assigned_zone_name = None
        if self.return_home and _dist_2d(
            drone.position["x"],
            drone.position["z"],
            drone.start_position["x"],
            drone.start_position["z"],
        ) > 1.2:
            ret_path = self.nav_grid.find_path(
                drone.position["x"],
                drone.position["z"],
                drone.start_position["x"],
                drone.start_position["z"],
            )
            drone.waypoints = [
                _Waypoint(x=wx, y=drone.start_position["y"], z=wz, kind="return")
                for wx, wz in ret_path
            ]
            drone.state = "returning"
        else:
            drone.waypoints = []
            drone.state = "completed"
            drone.progress = 100.0

    def start(self) -> None:
        if self.status != "ready":
            return
        self.status = "running"
        self.events.append({"t": 0.0, "type": "mission_started", "message": f"Mission '{self.mission_name}' started."})
        for did in self.drone_order:
            drone = self.drones[did]
            if drone.zone_queue:
                self._plan_next_task(drone)
            else:
                drone.state = "idle"
                drone.progress = 100.0

    def _detect_targets_near(self, drone: _DroneRuntime, zone: _ZoneRuntime | None) -> None:
        detect_radius = max(5.5, min(zone.width, zone.depth) * 0.4) if zone else 5.5
        for target in self.targets:
            if target["detected"]:
                continue
            if zone is not None and target["zoneId"] != zone.id:
                continue
            d = _dist_2d(drone.position["x"], drone.position["z"], target["position"]["x"], target["position"]["z"])
            if d <= detect_radius:
                target["detected"] = True
                target["detectedBy"] = drone.id
                target["detectedAt"] = round(self.elapsed_time, 2)
                drone.targets_found += 1
                self.events.append(
                    {
                        "t": round(self.elapsed_time, 2),
                        "type": "target_detected",
                        "message": f"{drone.id} detected {target['label']} in {zone.name if zone else target['zoneId']}.",
                    }
                )

    def _complete_zone(self, drone: _DroneRuntime, zone: _ZoneRuntime) -> None:
        # Ensure any target inside the completed zone is guaranteed detected upon 100% sweep coverage.
        for target in self.targets:
            if not target["detected"] and target["zoneId"] == zone.id:
                target["detected"] = True
                target["detectedBy"] = drone.id
                target["detectedAt"] = round(self.elapsed_time, 2)
                drone.targets_found += 1
                self.events.append(
                    {
                        "t": round(self.elapsed_time, 2),
                        "type": "target_detected",
                        "message": f"{drone.id} detected {target['label']} while completing {zone.name}.",
                    }
                )
        zone.progress = 100.0
        zone.status = "completed"
        drone.zones_completed += 1
        if drone.zone_queue and drone.zone_queue[0] == zone.id:
            drone.zone_queue.pop(0)
        self.events.append(
            {
                "t": round(self.elapsed_time, 2),
                "type": "zone_completed",
                "message": f"{zone.name} completed by {drone.id}.",
            }
        )
        self._plan_next_task(drone)

    def step(self, dt: float = 0.1) -> None:
        if self.status != "running":
            return
        dt = max(0.02, min(0.5, float(dt)))
        self.elapsed_time += dt
        self.step_count += 1

        # Compute movement for each active drone with pairwise separation
        for idx, did in enumerate(self.drone_order):
            drone = self.drones[did]
            if drone.state in ("idle", "completed", "failed"):
                continue

            if not drone.waypoints:
                if drone.state == "returning":
                    drone.state = "completed"
                    drone.progress = 100.0
                else:
                    self._plan_next_task(drone)
                continue

            wp = drone.waypoints[0]
            if wp.kind == "sweep":
                drone.state = "searching"
            elif wp.kind == "return":
                drone.state = "returning"
            else:
                drone.state = "moving"

            speed = self.search_speed if wp.kind == "sweep" else self.cruise_speed
            dx = wp.x - drone.position["x"]
            dy = wp.y - drone.position["y"]
            dz = wp.z - drone.position["z"]
            dist = math.sqrt(dx * dx + dy * dy + dz * dz)

            # Pairwise collision avoidance: adjust altitude/speed if close to higher-priority drone
            alt_offset = 0.0
            speed_factor = 1.0
            for other_idx, other_id in enumerate(self.drone_order):
                if other_id == did:
                    continue
                other = self.drones[other_id]
                if other.state in ("idle", "completed", "failed"):
                    continue
                sep = _dist_2d(drone.position["x"], drone.position["z"], other.position["x"], other.position["z"])
                if sep < self.min_separation * 1.4 and idx > other_idx:
                    speed_factor = 0.45
                    alt_offset = min(self.max_alt - wp.y, 1.8)

            effective_speed = speed * speed_factor
            step_dist = effective_speed * dt

            if dist <= max(0.45, step_dist):
                prev = dict(drone.position)
                drone.position = {"x": wp.x, "y": min(self.max_alt, wp.y + alt_offset), "z": wp.z}
                drone.distance_travelled += _dist_3d(prev, drone.position)
                drone.waypoints.pop(0)

                if wp.kind == "sweep" and wp.zone_id:
                    zone = self.zones[wp.zone_id]
                    zone.progress = round(min(99.0, (wp.sweep_index / max(1, wp.sweep_total)) * 100.0), 1)
                    drone.progress = zone.progress
                    self._detect_targets_near(drone, zone)
                    if wp.sweep_index >= wp.sweep_total:
                        self._complete_zone(drone, zone)
                elif wp.kind == "return" and not drone.waypoints:
                    drone.position = dict(drone.start_position)
                    drone.state = "completed"
                    drone.progress = 100.0
            else:
                inv = 1.0 / max(dist, 1e-6)
                vx = dx * inv * effective_speed
                vy = (dy + alt_offset) * inv * effective_speed
                vz = dz * inv * effective_speed
                prev = dict(drone.position)
                nx = max(-self.ground_w / 2.0, min(self.ground_w / 2.0, drone.position["x"] + vx * dt))
                ny = max(0.5, min(self.max_alt, drone.position["y"] + vy * dt))
                nz = max(-self.ground_d / 2.0, min(self.ground_d / 2.0, drone.position["z"] + vz * dt))
                drone.position = {"x": nx, "y": ny, "z": nz}
                drone.heading = math.atan2(vx, vz)
                moved = _dist_3d(prev, drone.position)
                drone.distance_travelled += moved
                drone._trail_accum += moved
                if drone._trail_accum >= 1.2:
                    drone._trail_accum = 0.0
                    drone.trail.append({k: round(v, 2) for k, v in drone.position.items()})
                    if len(drone.trail) > 260:
                        drone.trail.pop(0)

                if wp.kind == "searching" or wp.kind == "sweep":
                    zone = self.zones.get(wp.zone_id) if wp.zone_id else None
                    self._detect_targets_near(drone, zone)

        # Check overall mission completion
        enabled_zones = [self.zones[zid] for zid in self.zone_order if self.zones[zid].enabled]
        all_zones_done = all(z.status == "completed" for z in enabled_zones)
        assigned_drones_done = all(
            self.drones[did].state in ("completed", "idle")
            for did in self.drone_order
        )
        if all_zones_done and assigned_drones_done:
            for did in self.drone_order:
                if self.drones[did].state == "idle":
                    self.drones[did].state = "completed"
                    self.drones[did].progress = 100.0
            self.status = "completed"
            self.completed_at = _now_iso()
            self.events.append(
                {
                    "t": round(self.elapsed_time, 2),
                    "type": "mission_completed",
                    "message": f"Mission '{self.mission_name}' completed in {self.elapsed_time:.1f}s.",
                }
            )

    def _compute_metrics(self) -> dict[str, Any]:
        enabled_zones = [self.zones[zid] for zid in self.zone_order if self.zones[zid].enabled]
        total_zones = len(enabled_zones)
        completed_zones = sum(1 for z in enabled_zones if z.status == "completed")
        overall_coverage = (
            round(sum(z.progress for z in enabled_zones) / total_zones, 1)
            if total_zones > 0
            else 0.0
        )
        total_drones = len(self.drone_order)
        active_drones = sum(
            1 for did in self.drone_order if self.drones[did].state in ("moving", "searching", "returning")
        )
        completed_drones = sum(1 for did in self.drone_order if self.drones[did].state == "completed")
        targets_detected = sum(1 for t in self.targets if t["detected"])

        # Overall mission progress blends zone coverage (85%) and drone completion/return (15%)
        if self.status == "completed":
            mission_progress = 100.0
        elif total_zones > 0:
            drone_ratio = (completed_drones / max(1, total_drones)) * 100.0
            mission_progress = round(min(99.0, overall_coverage * 0.85 + drone_ratio * 0.15), 1)
        else:
            mission_progress = 0.0

        return {
            "elapsedTime": round(self.elapsed_time, 2),
            "stepCount": self.step_count,
            "totalDrones": total_drones,
            "activeDrones": active_drones,
            "completedDrones": completed_drones,
            "totalZones": total_zones,
            "completedZones": completed_zones,
            "targetsDetected": targets_detected,
            "totalTargets": len(self.targets),
            "overallCoverage": overall_coverage,
            "missionProgress": mission_progress,
        }

    def serialize_state(self) -> dict[str, Any]:
        metrics = self._compute_metrics()
        drones_out = []
        for did in self.drone_order:
            d = self.drones[did]
            planned = [
                {"x": round(wp.x, 2), "y": round(wp.y, 2), "z": round(wp.z, 2)}
                for wp in d.waypoints[:40]
            ]
            if planned:
                planned.insert(0, {k: round(v, 2) for k, v in d.position.items()})
            drones_out.append(
                {
                    "id": d.id,
                    "role": d.role,
                    "position": {k: round(v, 2) for k, v in d.position.items()},
                    "startPosition": d.start_position,
                    "heading": round(d.heading, 3),
                    "state": d.state,
                    "assignedZoneId": d.assigned_zone_id,
                    "assignedZoneName": d.assigned_zone_name,
                    "progress": round(d.progress, 1),
                    "distanceTravelled": round(d.distance_travelled, 2),
                    "zonesCompleted": d.zones_completed,
                    "targetsFound": d.targets_found,
                    "plannedPath": planned,
                    "trail": d.trail,
                }
            )

        zones_out = [
            {
                "id": self.zones[zid].id,
                "name": self.zones[zid].name,
                "status": self.zones[zid].status,
                "progress": round(self.zones[zid].progress, 1),
                "priority": self.zones[zid].priority,
                "assignedDroneId": self.zones[zid].assigned_drone_id,
                "enabled": self.zones[zid].enabled,
            }
            for zid in self.zone_order
        ]

        return {
            "missionId": self.mission_id,
            "missionName": self.mission_name,
            "status": self.status,
            "error": self.error_message,
            "navigationNote": self.navigation_note,
            "metrics": metrics,
            "drones": drones_out,
            "zones": zones_out,
            "targets": list(self.targets),
            "events": self.events[-20:],
        }

    def build_result(self) -> dict[str, Any] | None:
        if self.status not in ("completed", "failed"):
            return None
        metrics = self._compute_metrics()
        return {
            "missionId": self.mission_id,
            "missionName": self.mission_name,
            "status": self.status,
            "error": self.error_message,
            "executionTime": metrics["elapsedTime"],
            "totalDrones": metrics["totalDrones"],
            "completedDrones": metrics["completedDrones"],
            "totalZones": metrics["totalZones"],
            "completedZones": metrics["completedZones"],
            "targetsDetected": metrics["targetsDetected"],
            "totalTargets": metrics["totalTargets"],
            "overallCoverage": metrics["overallCoverage"],
            "dronePerformance": [
                {
                    "id": self.drones[did].id,
                    "role": self.drones[did].role,
                    "state": self.drones[did].state,
                    "zonesCompleted": self.drones[did].zones_completed,
                    "targetsFound": self.drones[did].targets_found,
                    "distanceTravelled": round(self.drones[did].distance_travelled, 2),
                }
                for did in self.drone_order
            ],
            "completedAt": self.completed_at or _now_iso(),
        }
