"""Python formation math and generators matching Drone Show Studio frontend 1:1."""

from __future__ import annotations

import math
from typing import Any

MIN_DRONE_COUNT = 1
MAX_DRONE_COUNT = 200


def clamp_drone_count(count: Any, fallback: int = 8) -> int:
    try:
        parsed = float(count)
    except (TypeError, ValueError):
        return fallback
    if not math.isfinite(parsed):
        return fallback
    return max(MIN_DRONE_COUNT, min(MAX_DRONE_COUNT, round(parsed)))


def _finite_float(val: Any, fallback: float) -> float:
    try:
        parsed = float(val)
    except (TypeError, ValueError):
        return fallback
    return parsed if math.isfinite(parsed) else fallback


def normalize_formation(formation: dict[str, Any]) -> dict[str, Any]:
    count = clamp_drone_count(formation.get("count", formation.get("droneCount", 8)), 8)
    spacing = max(0.2, _finite_float(formation.get("spacing"), 3.0))
    altitude = max(0.5, _finite_float(formation.get("altitude"), 12.0))
    scale = max(0.1, _finite_float(formation.get("scale"), 1.0))
    rot = formation.get("rotation") or {}
    pos = formation.get("position") or {}
    rotation = {
        "x": _finite_float(rot.get("x"), 0.0),
        "y": _finite_float(rot.get("y"), 0.0),
        "z": _finite_float(rot.get("z"), 0.0),
    }
    position = {
        "x": _finite_float(pos.get("x"), 0.0),
        "y": _finite_float(pos.get("y"), 0.0),
        "z": _finite_float(pos.get("z"), 0.0),
    }
    raw_overrides = formation.get("overrides") or {}
    overrides: dict[str, list[float]] = {}
    if isinstance(raw_overrides, dict):
        for k, v in raw_overrides.items():
            if isinstance(k, str) and k.isdigit() and 0 <= int(k) < count:
                if isinstance(v, list) and len(v) == 3 and all(math.isfinite(_finite_float(c, math.nan)) for c in v):
                    overrides[k] = [float(c) for c in v]

    return {
        **formation,
        "type": str(formation.get("type") or "line"),
        "count": count,
        "spacing": spacing,
        "altitude": altitude,
        "scale": scale,
        "rotation": rotation,
        "position": position,
        "overrides": overrides,
    }


def _euler_xyz_to_quat(rx: float, ry: float, rz: float) -> tuple[float, float, float, float]:
    c1, c2, c3 = math.cos(rx / 2.0), math.cos(ry / 2.0), math.cos(rz / 2.0)
    s1, s2, s3 = math.sin(rx / 2.0), math.sin(ry / 2.0), math.sin(rz / 2.0)
    return (
        s1 * c2 * c3 + c1 * s2 * s3,
        c1 * s2 * c3 - s1 * c2 * s3,
        c1 * c2 * s3 + s1 * s2 * c3,
        c1 * c2 * c3 - s1 * s2 * s3,
    )


def _rotate_by_quat(pt: tuple[float, float, float], q: tuple[float, float, float, float]) -> tuple[float, float, float]:
    px, py, pz = pt
    qx, qy, qz, qw = q
    ix = qw * px + qy * pz - qz * py
    iy = qw * py + qz * px - qx * pz
    iz = qw * pz + qx * py - qy * px
    iw = -qx * px - qy * py - qz * pz
    return (
        ix * qw + iw * -qx + iy * -qz - iz * -qy,
        iy * qw + iw * -qy + iz * -qx - ix * -qz,
        iz * qw + iw * -qz + ix * -qy - iy * -qx,
    )


def local_to_world_point(local_pt: tuple[float, float, float], norm: dict[str, Any]) -> tuple[float, float, float]:
    ox = norm["position"]["x"]
    oy = norm["altitude"] + norm["position"]["y"]
    oz = norm["position"]["z"]
    scale = norm["scale"]
    rot = norm["rotation"]
    scaled = (local_pt[0] * scale, local_pt[1] * scale, local_pt[2] * scale)
    q = _euler_xyz_to_quat(rot["x"], rot["y"], rot["z"])
    rx, ry, rz = _rotate_by_quat(scaled, q)
    return (rx + ox, max(0.6, ry + oy), rz + oz)


def _add_square_layer(points: list[tuple[float, float, float]], count: int, extent: float, y: float) -> None:
    side = max(1, math.ceil(math.sqrt(count)))
    denom = max(1, side - 1)
    for i in range(count):
        col = i % side
        row = i // side
        points.append(((col / denom - 0.5) * extent, y, (row / denom - 0.5) * extent))


def generate_formation(ftype: str, count: int, spacing: float = 3.0) -> list[tuple[float, float, float]]:
    total = max(1, round(count))
    gap = max(0.2, float(spacing))
    points: list[tuple[float, float, float]] = []

    if ftype == "circle":
        radius = max(gap, gap * total / (math.pi * 2.0))
        for i in range(total):
            angle = i / total * math.pi * 2.0
            points.append((math.cos(angle) * radius, 0.0, math.sin(angle) * radius))
    elif ftype == "sphere":
        radius = max(gap * 1.5, gap * (total ** (1.0 / 3.0)))
        golden = math.pi * (3.0 - math.sqrt(5.0))
        for i in range(total):
            y = 1.0 - 2.0 * ((i + 0.5) / total)
            ring = math.sqrt(max(0.0, 1.0 - y * y))
            angle = golden * i
            points.append((math.cos(angle) * ring * radius, y * radius, math.sin(angle) * ring * radius))
    elif ftype == "line":
        for i in range(total):
            points.append(((i - (total - 1) / 2.0) * gap, 0.0, 0.0))
    elif ftype == "grid":
        cols = math.ceil(math.sqrt(total))
        rows = math.ceil(total / cols)
        for i in range(total):
            points.append(((i % cols - (cols - 1) / 2.0) * gap, 0.0, ((i // cols) - (rows - 1) / 2.0) * gap))
    elif ftype == "v":
        points.append((0.0, 0.0, 0.0))
        for i in range(1, total):
            arm = math.ceil(i / 2.0)
            points.append(((1.0 if i % 2 else -1.0) * arm * gap, 0.0, arm * gap))
    elif ftype == "diamond":
        radius = max(gap * 2.0, gap * total / 8.0)
        verts = [(0.0, 0.0, radius), (radius, 0.0, 0.0), (0.0, 0.0, -radius), (-radius, 0.0, 0.0)]
        for i in range(total):
            pos = i / total * 4.0
            edge = int(math.floor(pos)) % 4
            t = pos - math.floor(pos)
            a, b = verts[edge], verts[(edge + 1) % 4]
            points.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t))
    elif ftype == "arrow":
        shaft_count = max(2, int(math.floor(total * 0.55)))
        head_count = total - shaft_count
        shaft_len = max(gap * 2.0, shaft_count * gap * 0.7)
        for i in range(shaft_count):
            points.append((0.0, 0.0, -shaft_len / 2.0 + (i / max(1, shaft_count - 1)) * shaft_len * 0.72))
        if head_count > 0:
            points.append((0.0, 0.0, shaft_len / 2.0))
        i = 1
        while len(points) < total:
            step = math.ceil(i / 2.0)
            points.append(((1.0 if i % 2 else -1.0) * step * gap * 0.7, 0.0, shaft_len / 2.0 - step * gap * 0.5))
            i += 1
    elif ftype == "cube":
        half = max(gap, gap * (total ** (1.0 / 3.0)) * 0.7)
        face_side = max(1, math.ceil(math.sqrt(math.ceil(total / 6.0))))
        faces = [("x", half), ("x", -half), ("y", half), ("y", -half), ("z", half), ("z", -half)]
        denom = max(1, face_side - 1)
        for i in range(total):
            normal, sign = faces[i % 6]
            layer = i // 6
            u = (layer % face_side) / denom * 2.0 - 1.0
            v = ((layer // face_side) % face_side) / denom * 2.0 - 1.0
            if normal == "x":
                points.append((sign, u * half, v * half))
            elif normal == "y":
                points.append((u * half, sign, v * half))
            else:
                points.append((u * half, v * half, sign))
    elif ftype == "helix":
        radius = max(gap * 1.5, gap * 2.0)
        for i in range(total):
            angle = i / max(1, total - 1) * math.pi * 5.0
            points.append((math.cos(angle) * radius, (i - (total - 1) / 2.0) * gap * 0.45, math.sin(angle) * radius))
    elif ftype == "pyramid":
        base_count = max(1, math.ceil(total * 0.55))
        middle_count = max(1, math.ceil(total * 0.3))
        _add_square_layer(points, base_count, max(gap * 2.0, math.sqrt(base_count) * gap), 0.0)
        _add_square_layer(points, min(middle_count, total - len(points)), gap * 1.5, gap * 1.2)
        if len(points) < total:
            _add_square_layer(points, total - len(points), gap * 0.35, gap * 2.4)
    elif ftype == "layered-rings":
        layers = min(4, max(2, math.ceil(total ** (1.0 / 3.0))))
        for idx in range(total):
            layer = idx % layers
            ring_count = math.ceil(total / layers)
            ring_idx = idx // layers
            radius = max(gap * 1.5, gap * (1.4 + layer * 0.35))
            angle = ring_idx / ring_count * math.pi * 2.0 + layer * 0.4
            points.append((math.cos(angle) * radius, (layer - (layers - 1) / 2.0) * gap * 1.1, math.sin(angle) * radius))
    elif ftype == "double-helix":
        radius = max(gap * 1.5, gap * 2.2)
        for idx in range(total):
            strand = idx % 2
            turn = idx // 2
            strand_count = math.ceil(total / 2)
            angle = turn / max(1, strand_count - 1) * math.pi * 5.0 + strand * math.pi
            points.append((math.cos(angle) * radius, (turn - (strand_count - 1) / 2.0) * gap * 0.45, math.sin(angle) * radius))
    elif ftype == "torus":
        major = max(gap * 2.5, gap * math.sqrt(total) * 0.8)
        minor = max(gap * 0.65, gap * 0.9)
        tube_seg = max(4, math.ceil(math.sqrt(total)))
        for idx in range(total):
            maj_i = idx // tube_seg
            min_i = idx % tube_seg
            u = maj_i / max(1, math.ceil(total / tube_seg)) * math.pi * 2.0
            v = min_i / tube_seg * math.pi * 2.0
            ring = major + math.cos(v) * minor
            points.append((math.cos(u) * ring, math.sin(v) * minor, math.sin(u) * ring))
    elif ftype == "starburst":
        rays = min(12, max(5, math.ceil(math.sqrt(total))))
        for idx in range(total):
            ray = idx % rays
            radius = gap * (1.0 + (idx // rays) * 0.9)
            angle = ray / rays * math.pi * 2.0
            y = math.sin(angle * 2.0) * gap * 0.35 * (1.0 + (idx // rays) * 0.2)
            points.append((math.cos(angle) * radius, y, math.sin(angle) * radius))
    elif ftype == "galaxy-spiral":
        arms = 3
        for idx in range(total):
            arm = idx % arms
            dist = gap * (1.0 + (idx // arms) * 0.55)
            angle = arm / arms * math.pi * 2.0 + (idx // arms) * 0.48
            points.append((math.cos(angle) * dist, math.sin(angle * 1.7) * gap * 0.45, math.sin(angle) * dist))
    elif ftype == "wave-ribbon":
        width = max(2, math.ceil(math.sqrt(total)))
        rows = math.ceil(total / width)
        for idx in range(total):
            row = idx // width
            col = idx % width
            x = (row - (rows - 1) / 2.0) * gap
            z = (col - (width - 1) / 2.0) * gap
            y = math.sin(row * 0.8) * gap * 0.8 + math.cos(col * 0.7) * gap * 0.25
            points.append((x, y, z))
    else:
        for i in range(total):
            points.append(((i - (total - 1) / 2.0) * gap, 0.0, 0.0))

    return points[:total]


def formation_world_positions(formation: dict[str, Any]) -> list[tuple[float, float, float]]:
    norm = normalize_formation(formation)
    base = generate_formation(norm["type"], norm["count"], norm["spacing"])
    overrides = norm.get("overrides") or {}
    out: list[tuple[float, float, float]] = []
    for idx, pt in enumerate(base):
        ovr = overrides.get(str(idx))
        local = (float(ovr[0]), float(ovr[1]), float(ovr[2])) if ovr else pt
        out.append(local_to_world_point(local, norm))
    return out


def resolve_transition_timing(
    from_step: dict[str, Any] | None,
    to_step: dict[str, Any] | None,
    transitions: list[dict[str, Any]] | None = None,
) -> tuple[float, float]:
    from_id = from_step.get("id") if from_step else None
    to_id = to_step.get("id") if to_step else None
    for item in transitions or []:
        if item.get("fromId") == from_id and item.get("toId") == to_id:
            dur = max(0.0, _finite_float(item.get("duration"), 3.0))
            hold = max(0.0, _finite_float(item.get("holdDuration"), 5.0))
            return dur, hold
    dur = max(0.0, _finite_float(from_step.get("transition") if from_step else None, 3.0))
    hold = max(0.0, _finite_float(to_step.get("duration") if to_step else None, 5.0))
    return dur, hold


def compute_show_duration(timeline: list[dict[str, Any]], transitions: list[dict[str, Any]] | None = None) -> float:
    if not timeline:
        return 0.0
    if len(timeline) == 1:
        return max(0.0, _finite_float(timeline[0].get("duration"), 5.0))
    total = 0.0
    for i in range(len(timeline) - 1):
        dur, hold = resolve_transition_timing(timeline[i], timeline[i + 1], transitions)
        total += dur + hold
    return total
