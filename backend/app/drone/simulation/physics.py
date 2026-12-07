"""Shared 3D geometry, obstacle extraction, and hard safety constraints for Drone Lab."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np


@dataclass(frozen=True)
class ObstacleVolume:
    """Axis-aligned 3D bounding volume for an obstacle, structure, or restricted zone."""

    obj_id: str
    name: str
    min_x: float
    max_x: float
    min_y: float
    max_y: float
    min_z: float
    max_z: float
    is_restricted: bool = False

    def contains(self, x: float, y: float, z: float, margin: float = 0.0) -> bool:
        return (
            (self.min_x - margin) <= x <= (self.max_x + margin)
            and (self.min_y - margin) <= y <= (self.max_y + margin)
            and (self.min_z - margin) <= z <= (self.max_z + margin)
        )

    def distance_and_repulsion(
        self, x: float, y: float, z: float, margin: float = 0.0
    ) -> tuple[float, tuple[float, float, float]]:
        """Return signed-like clearance distance and outward unit-ish repulsion vector."""
        bx0, bx1 = self.min_x - margin, self.max_x + margin
        by0, by1 = self.min_y - margin, self.max_y + margin
        bz0, bz1 = self.min_z - margin, self.max_z + margin

        cx = min(max(x, bx0), bx1)
        cy = min(max(y, by0), by1)
        cz = min(max(z, bz0), bz1)
        dx, dy, dz = x - cx, y - cy, z - cz
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        if dist > 1e-6:
            return dist, (dx / dist, dy / dist, dz / dist)

        # Inside volume: push out along nearest face (for restricted zones, prefer XZ horizontal exit)
        pen_x0, pen_x1 = x - bx0, bx1 - x
        pen_z0, pen_z1 = z - bz0, bz1 - z
        pen_y1 = by1 - y
        candidates = [
            (pen_x0, (-1.0, 0.0, 0.0)),
            (pen_x1, (1.0, 0.0, 0.0)),
            (pen_z0, (0.0, 0.0, -1.0)),
            (pen_z1, (0.0, 0.0, 1.0)),
        ]
        if not self.is_restricted and pen_y1 >= 0.0:
            candidates.append((pen_y1, (0.0, 1.0, 0.0)))
        _, normal = min(candidates, key=lambda item: item[0])
        return 0.0, normal


def is_blocking_object(obj: dict[str, Any]) -> bool:
    category = str(obj.get("category") or "").lower()
    obj_type = str(obj.get("type") or "").lower()
    if category == "spawn":
        return False
    if category == "restricted" or "no-fly" in obj_type or "restricted" in obj_type:
        return True
    if obj.get("visible") is False:
        return False
    road_keywords = ("road", "path", "sidewalk", "crosswalk", "pavement", "curb", "lane")
    if any(kw in obj_type for kw in road_keywords):
        return False
    return True


def extract_obstacle_volumes(environment: dict[str, Any]) -> list[ObstacleVolume]:
    """Extract 3D AABB obstacle & restricted-zone volumes from a saved environment."""
    ground = environment.get("ground") or {}
    max_alt = max(10.0, float(ground.get("maxAltitude", 120.0)))
    volumes: list[ObstacleVolume] = []

    for obj in environment.get("objects", []):
        if not isinstance(obj, dict) or not is_blocking_object(obj):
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

        yaw = float(rot.get("y", 0.0))
        cos_y = abs(math.cos(yaw))
        sin_y = abs(math.sin(yaw))
        eff_w = max(0.5, w * cos_y + d * sin_y)
        eff_d = max(0.5, w * sin_y + d * cos_y)

        if is_restricted:
            min_y = 0.0
            max_y = max_alt
        else:
            top_y = h if obj.get("assetId") else (py + h / 2.0)
            bottom_y = 0.0 if obj.get("assetId") else max(0.0, py - h / 2.0)
            min_y = bottom_y
            max_y = max(bottom_y + 0.5, top_y)

        volumes.append(
            ObstacleVolume(
                obj_id=str(obj.get("id") or "obstacle"),
                name=str(obj.get("name") or obj_type or "Obstacle"),
                min_x=px - eff_w / 2.0,
                max_x=px + eff_w / 2.0,
                min_y=min_y,
                max_y=max_y,
                min_z=pz - eff_d / 2.0,
                max_z=pz + eff_d / 2.0,
                is_restricted=is_restricted,
            )
        )
    return volumes


def nearest_obstacle_info(
    pos: tuple[float, float, float],
    volumes: list[ObstacleVolume],
    ground_w: float,
    ground_d: float,
    max_alt: float,
    margin: float = 1.0,
) -> tuple[float, tuple[float, float, float]]:
    """Return distance to nearest obstacle/restricted/boundary and away-pointing direction."""
    x, y, z = pos
    half_w = ground_w / 2.0
    half_d = ground_d / 2.0

    # Check boundary clearances first
    boundary_candidates = [
        (half_w - x, (-1.0, 0.0, 0.0)),
        (x + half_w, (1.0, 0.0, 0.0)),
        (half_d - z, (0.0, 0.0, -1.0)),
        (z + half_d, (0.0, 0.0, 1.0)),
        (max_alt - y, (0.0, -1.0, 0.0)),
        (y - 0.5, (0.0, 1.0, 0.0)),
    ]
    best_dist, away = min(boundary_candidates, key=lambda c: c[0])

    for vol in volumes:
        d, n = vol.distance_and_repulsion(x, y, z, margin=margin)
        if d < best_dist:
            best_dist = d
            away = n

    return max(0.0, best_dist), away


def project_out_of_volumes(
    pos: np.ndarray,
    volumes: list[ObstacleVolume],
    ground_w: float,
    ground_d: float,
    max_alt: float,
    *,
    obstacle_margin: float = 1.0,
    boundary_margin: float = 1.0,
) -> tuple[np.ndarray, int]:
    """Clamp position inside world bounds and project out of any obstacle/no-fly volume."""
    violations = 0
    nx, ny, nz = float(pos[0]), float(pos[1]), float(pos[2])
    if not (math.isfinite(nx) and math.isfinite(ny) and math.isfinite(nz)):
        violations += 1
        nx = nx if math.isfinite(nx) else 0.0
        ny = ny if math.isfinite(ny) else 2.0
        nz = nz if math.isfinite(nz) else 0.0

    half_w = max(2.0, ground_w / 2.0 - boundary_margin)
    half_d = max(2.0, ground_d / 2.0 - boundary_margin)
    min_alt = 0.6
    top_alt = max(2.0, max_alt - 0.5)

    if nx < -half_w or nx > half_w or nz < -half_d or nz > half_d or ny < min_alt or ny > top_alt:
        violations += 1
        nx = min(max(nx, -half_w), half_w)
        nz = min(max(nz, -half_d), half_d)
        ny = min(max(ny, min_alt), top_alt)

    # Bounded multi-pass projection handles touching/overlapping obstacles cleanly
    for pass_idx in range(4):
        moved = False
        for vol in volumes:
            if vol.contains(nx, ny, nz, margin=obstacle_margin):
                violations += 1
                moved = True
                candidates: list[tuple[float, float, float, float]] = [
                    (abs(nx - (vol.min_x - obstacle_margin - 0.05)), vol.min_x - obstacle_margin - 0.05, ny, nz),
                    (abs((vol.max_x + obstacle_margin + 0.05) - nx), vol.max_x + obstacle_margin + 0.05, ny, nz),
                    (abs(nz - (vol.min_z - obstacle_margin - 0.05)), nx, ny, vol.min_z - obstacle_margin - 0.05),
                    (abs((vol.max_z + obstacle_margin + 0.05) - nz), nx, ny, vol.max_z + obstacle_margin + 0.05),
                ]
                if not vol.is_restricted:
                    cy_top = vol.max_y + obstacle_margin + 0.05
                    if cy_top <= top_alt:
                        candidates.append((abs(cy_top - ny), nx, cy_top, nz))
                candidates.sort(key=lambda item: item[0])

                # On retry passes, prefer an exit face that does not land inside another volume
                chosen = None
                for _, cx, cy, cz in candidates:
                    cx_c = min(max(cx, -half_w), half_w)
                    cy_c = min(max(cy, min_alt), top_alt)
                    cz_c = min(max(cz, -half_d), half_d)
                    if not any(other.contains(cx_c, cy_c, cz_c, margin=obstacle_margin) for other in volumes):
                        chosen = (cx_c, cy_c, cz_c)
                        break
                if chosen is None:
                    # Pick nearest valid exit (use second-nearest on retry to avoid 2-box ping-pong)
                    pick = candidates[min(pass_idx, len(candidates) - 1)]
                    chosen = (
                        min(max(pick[1], -half_w), half_w),
                        min(max(pick[2], min_alt), top_alt),
                        min(max(pick[3], -half_d), half_d),
                    )
                nx, ny, nz = chosen
        if not moved:
            break

    return np.array([nx, ny, nz], dtype=np.float64), violations


def enforce_multi_drone_safety(
    positions: np.ndarray,
    desired_velocities: np.ndarray,
    dt: float,
    max_speed: float,
    volumes: list[ObstacleVolume],
    ground_w: float,
    ground_d: float,
    max_alt: float,
    min_separation: float = 2.5,
    obstacle_margin: float = 1.0,
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Apply simultaneous movement with hard boundary, obstacle, and collision constraints.

    Returns ``(new_positions, actual_velocities, safety_stats)``.
    """
    n = positions.shape[0]
    if n == 0:
        return positions.copy(), desired_velocities.copy(), {
            "collisions": 0,
            "unsafe_separations": 0,
            "obstacle_violations": 0,
            "min_separation": None,
            "events": [],
        }

    collision_radius = max(0.75, min(1.2, min_separation * 0.45))
    safe_vel = np.nan_to_num(
        desired_velocities.astype(np.float64, copy=True),
        nan=0.0,
        posinf=max_speed,
        neginf=-max_speed,
    )

    # Speed limit enforcement
    speeds = np.linalg.norm(safe_vel, axis=1, keepdims=True)
    over = speeds > max_speed
    if np.any(over):
        safe_vel = np.where(over, safe_vel * (max_speed / np.maximum(speeds, 1e-8)), safe_vel)

    # Proactive pairwise velocity barrier before integration
    if n > 1:
        for i in range(n):
            for j in range(i + 1, n):
                diff = positions[i] - positions[j]
                dist = float(np.linalg.norm(diff))
                if dist < min_separation * 1.15:
                    if dist < 1e-4:
                        direction = np.array([1.0, 0.25, 0.0], dtype=np.float64)
                        direction /= np.linalg.norm(direction)
                    else:
                        direction = diff / dist
                    # Remove approaching relative velocity along the separation axis
                    rel_vel = safe_vel[i] - safe_vel[j]
                    closing = float(np.dot(rel_vel, direction))
                    if closing < 0.0:
                        correction = (-closing * 0.55) * direction
                        safe_vel[i] += correction
                        safe_vel[j] -= correction
                    # Soft push apart when inside min_separation
                    if dist < min_separation:
                        push = ((min_separation - dist) / max(dt, 0.05)) * 0.35
                        push = min(push, max_speed * 0.5)
                        safe_vel[i] += direction * push
                        safe_vel[j] -= direction * push

    # Re-clamp speeds after barrier
    speeds = np.linalg.norm(safe_vel, axis=1, keepdims=True)
    over = speeds > max_speed
    if np.any(over):
        safe_vel = np.where(over, safe_vel * (max_speed / np.maximum(speeds, 1e-8)), safe_vel)

    raw_next = positions + safe_vel * dt

    # Obstacle & boundary projection
    obstacle_violations = 0
    events: list[dict[str, Any]] = []
    projected = np.empty_like(raw_next)
    for i in range(n):
        p_out, viol = project_out_of_volumes(
            raw_next[i],
            volumes,
            ground_w,
            ground_d,
            max_alt,
            obstacle_margin=obstacle_margin,
        )
        projected[i] = p_out
        if viol > 0:
            obstacle_violations += viol

    # Post-integration hard collision guard: separate overlapping drones if still too close
    collisions = 0
    unsafe_separations = 0
    min_sep_observed: float | None = None

    if n > 1:
        for i in range(n):
            for j in range(i + 1, n):
                diff = projected[i] - projected[j]
                dist = float(np.linalg.norm(diff))
                if min_sep_observed is None or dist < min_sep_observed:
                    min_sep_observed = dist
                if dist < min_separation:
                    unsafe_separations += 1
                    if dist < collision_radius:
                        collisions += 1
                        if len(events) < 5:
                            events.append({
                                "type": "collision_prevented",
                                "drones": [i, j],
                                "distance": round(dist, 3),
                            })
                        # Hard separation impulse to enforce minimum physical clearance
                        if dist < 1e-4:
                            axis = np.array([1.0, 0.0, 0.0], dtype=np.float64)
                        else:
                            axis = diff / dist
                        deficit = (collision_radius - dist) * 0.52
                        projected[i] += axis * deficit
                        projected[j] -= axis * deficit
                        projected[i], _ = project_out_of_volumes(
                            projected[i], volumes, ground_w, ground_d, max_alt, obstacle_margin=obstacle_margin
                        )
                        projected[j], _ = project_out_of_volumes(
                            projected[j], volumes, ground_w, ground_d, max_alt, obstacle_margin=obstacle_margin
                        )

    actual_vel = (projected - positions) / max(dt, 1e-6)
    return projected, actual_vel, {
        "collisions": collisions,
        "unsafe_separations": unsafe_separations,
        "obstacle_violations": obstacle_violations,
        "min_separation": min_sep_observed,
        "events": events,
    }
