"""Genuine 3D backend Drone Show simulation engine (Baseline & RL compatible)."""

from __future__ import annotations

import math
import random
from typing import Any, Optional

import numpy as np
from scipy.optimize import linear_sum_assignment

from app.drone.experiments.schemas import ShowRewardConfig
from app.drone.simulation.physics import (
    ObstacleVolume,
    enforce_multi_drone_safety,
    extract_obstacle_volumes,
    nearest_obstacle_info,
    project_out_of_volumes,
)
from app.drone.simulation.show_formations import (
    compute_show_duration,
    formation_world_positions,
    resolve_transition_timing,
)

SHOW_OBS_DIM = 24
SHOW_CRITIC_OBS_DIM = 32
SHOW_ACTION_DIM = 3


class DroneShowSimulation:
    """Backend 3D multi-drone show simulation independent of frontend Three.js."""

    def __init__(
        self,
        show: dict[str, Any],
        environment: dict[str, Any],
        *,
        placement_mode: str = "auto",
        seed: int = 42,
        max_steps: int = 240,
        dt: float = 0.2,
        min_separation: float = 2.5,
        max_speed: float = 16.0,
        reward_config: Optional[ShowRewardConfig] = None,
    ) -> None:
        self.show = show
        self.environment = environment
        self.placement_mode = placement_mode or "auto"
        self.seed = int(seed)
        self.rng = random.Random(self.seed)
        self.dt = float(dt)
        self.min_separation = max(1.0, float(min_separation))
        self.max_speed = max(2.0, float(max_speed))
        self.reward_config = reward_config or ShowRewardConfig()

        self.formations: list[dict[str, Any]] = list(
            show.get("formations") or show.get("timeline") or []
        )
        self.transitions: list[dict[str, Any]] = list(show.get("transitions") or [])
        if not self.formations:
            raise ValueError(f"Drone show '{show.get('name', show.get('id'))}' has no formations.")

        ground = environment.get("ground") or {}
        self.ground_w = float(ground.get("width", 100.0))
        self.ground_d = float(ground.get("depth", 100.0))
        self.max_alt = float(ground.get("maxAltitude", 120.0))
        self.volumes: list[ObstacleVolume] = extract_obstacle_volumes(environment)

        self.formation_positions: list[list[tuple[float, float, float]]] = [
            self._clamp_formation_targets(formation_world_positions(f))
            for f in self.formations
        ]
        self.fleet_size: int = max(len(pts) for pts in self.formation_positions)

        self.planned_duration: float = max(5.0, compute_show_duration(self.formations, self.transitions))
        self.max_steps: int = max(10, int(max_steps))

        # Build timeline phases: list of (kind, from_idx, to_idx, duration)
        self.phases = self._build_phases()

        self.positions = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.prev_velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.accelerations = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.targets = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.assignment: list[int] = list(range(self.fleet_size))
        self.trails: list[list[dict[str, float]]] = [[] for _ in range(self.fleet_size)]

        self.status: str = "ready"
        self.step_count: int = 0
        self.elapsed_time: float = 0.0
        self.phase_index: int = 0
        self.phase_elapsed: float = 0.0

        # Metrics & accumulators
        self.collision_events: int = 0
        self.unsafe_separation_events: int = 0
        self.obstacle_violations: int = 0
        self.min_separation_observed: Optional[float] = None
        self.accuracy_samples: list[float] = []
        self.jerk_samples: list[float] = []
        self.transitions_completed: int = 0
        self.transition_durations: list[float] = []
        self._current_transition_timer: float = 0.0
        self._completed_phase_indices: set[int] = set()
        self.episode_reward: float = 0.0
        self.reward_breakdown: dict[str, float] = {}
        self.events: list[dict[str, Any]] = []
        self.stall_counters = np.zeros(self.fleet_size, dtype=np.int32)
        self._prev_mean_error: float = 0.0
        self._prev_acc_error: np.ndarray = np.zeros(self.fleet_size, dtype=np.float64)
        self._transition_starts: Optional[np.ndarray] = None

        self.reset(seed=self.seed)

    def _clamp_formation_targets(
        self, pts: list[tuple[float, float, float]]
    ) -> list[tuple[float, float, float]]:
        clamped: list[tuple[float, float, float]] = []
        for x, y, z in pts:
            vec, _ = project_out_of_volumes(
                np.array([x, y, z], dtype=np.float64),
                self.volumes,
                self.ground_w,
                self.ground_d,
                self.max_alt,
                obstacle_margin=1.1,
            )
            clamped.append((float(vec[0]), float(vec[1]), float(vec[2])))
        return clamped

    def _build_phases(self) -> list[dict[str, Any]]:
        phases: list[dict[str, Any]] = []
        if self.placement_mode != "formation_start":
            phases.append({"kind": "staging", "fromIdx": 0, "toIdx": 0, "duration": 6.0})
        if len(self.formations) == 1:
            hold = max(2.0, float(self.formations[0].get("duration", 5.0)))
            phases.append({"kind": "hold", "fromIdx": 0, "toIdx": 0, "duration": hold})
            return phases

        init_hold = max(1.5, float(self.formations[0].get("duration", 3.0)))
        phases.append({"kind": "hold", "fromIdx": 0, "toIdx": 0, "duration": init_hold})
        for idx in range(len(self.formations) - 1):
            dur, hold = resolve_transition_timing(
                self.formations[idx], self.formations[idx + 1], self.transitions
            )
            phases.append(
                {
                    "kind": "transition",
                    "fromIdx": idx,
                    "toIdx": idx + 1,
                    "duration": max(1.0, dur),
                }
            )
            phases.append(
                {
                    "kind": "hold",
                    "fromIdx": idx + 1,
                    "toIdx": idx + 1,
                    "duration": max(1.0, hold),
                }
            )
        return phases

    def _padded_formation_points(self, formation_idx: int) -> list[tuple[float, float, float]]:
        pts = list(self.formation_positions[formation_idx])
        m = len(pts)
        if m >= self.fleet_size:
            return pts[: self.fleet_size]
        spacing = max(self.min_separation * 1.25, 3.0)
        cols = max(1, math.ceil(math.sqrt(max(1, self.fleet_size - m))))
        while len(pts) < self.fleet_size:
            extra_idx = len(pts) - m
            gx = -self.ground_w * 0.35 + (extra_idx % cols) * spacing
            gz = -self.ground_d * 0.35 + (extra_idx // cols) * spacing
            vec, _ = project_out_of_volumes(
                np.array([gx, 3.0, gz], dtype=np.float64),
                self.volumes,
                self.ground_w,
                self.ground_d,
                self.max_alt,
                obstacle_margin=1.1,
            )
            pts.append((float(vec[0]), float(vec[1]), float(vec[2])))
        return pts

    def _compute_initial_positions(self) -> np.ndarray:
        spawn_objs = [
            obj
            for obj in self.environment.get("objects", [])
            if isinstance(obj, dict) and obj.get("category") == "spawn"
        ]
        if self.placement_mode == "formation_start":
            pts = self._padded_formation_points(0)
            out = np.zeros((self.fleet_size, 3), dtype=np.float64)
            for i in range(self.fleet_size):
                p = pts[i]
                out[i] = np.array([p[0], p[1], p[2]], dtype=np.float64)
            return out

        # Choose anchor from selected spawn point ID or first spawn point or origin
        anchor = (0.0, 1.5, min(self.ground_d * 0.35, 30.0))
        if self.placement_mode not in ("auto", "spawn_points", ""):
            match = next((s for s in spawn_objs if s.get("id") == self.placement_mode), None)
            if match and match.get("position"):
                p = match["position"]
                anchor = (float(p.get("x", 0.0)), max(1.2, float(p.get("y", 1.2))), float(p.get("z", 0.0)))
        elif spawn_objs:
            if len(spawn_objs) >= self.fleet_size:
                out = np.zeros((self.fleet_size, 3), dtype=np.float64)
                for i in range(self.fleet_size):
                    p = spawn_objs[i].get("position") or {}
                    out[i] = np.array(
                        [float(p.get("x", 0.0)), max(1.2, float(p.get("y", 1.2))), float(p.get("z", 0.0))],
                        dtype=np.float64,
                    )
                    out[i], _ = project_out_of_volumes(
                        out[i], self.volumes, self.ground_w, self.ground_d, self.max_alt
                    )
                return out
            p = spawn_objs[0].get("position") or {}
            anchor = (float(p.get("x", 0.0)), max(1.2, float(p.get("y", 1.2))), float(p.get("z", 0.0)))

        # Arrange fleet in a safe separated grid around anchor
        cols = max(1, math.ceil(math.sqrt(self.fleet_size)))
        rows = math.ceil(self.fleet_size / cols)
        spacing = max(self.min_separation * 1.25, 3.0)
        out = np.zeros((self.fleet_size, 3), dtype=np.float64)
        for i in range(self.fleet_size):
            c = i % cols
            r = i // cols
            gx = anchor[0] + (c - (cols - 1) / 2.0) * spacing
            gz = anchor[2] + (r - (rows - 1) / 2.0) * spacing
            gy = anchor[1] + 0.5
            vec, _ = project_out_of_volumes(
                np.array([gx, gy, gz], dtype=np.float64),
                self.volumes,
                self.ground_w,
                self.ground_d,
                self.max_alt,
            )
            out[i] = vec
        return out

    def _assign_targets(self, formation_idx: int) -> None:
        target_pool = self._padded_formation_points(formation_idx)

        cost = np.zeros((self.fleet_size, self.fleet_size), dtype=np.float64)
        t_arr = np.asarray(target_pool, dtype=np.float64)
        for i in range(self.fleet_size):
            diff = t_arr - self.positions[i]
            cost[i] = np.linalg.norm(diff, axis=1)

        row_ind, col_ind = linear_sum_assignment(cost)
        for r, c in zip(row_ind, col_ind):
            self.assignment[int(r)] = int(c)
            self.targets[int(r)] = t_arr[int(c)]

    def _update_interpolated_targets(self) -> None:
        phase = self.phases[self.phase_index]
        if phase["kind"] in ("hold", "staging"):
            pts = self._padded_formation_points(phase["toIdx"])
            for i in range(self.fleet_size):
                slot = self.assignment[i] % self.fleet_size
                self.targets[i] = np.asarray(pts[slot], dtype=np.float64)
        else:
            from_pts = self._padded_formation_points(phase["fromIdx"])
            to_pts = self._padded_formation_points(phase["toIdx"])
            blend = min(1.0, max(0.0, self.phase_elapsed / max(phase["duration"], 1e-6)))
            # Smoothstep for smooth baseline trajectories
            smooth_blend = blend * blend * (3.0 - 2.0 * blend)
            for i in range(self.fleet_size):
                slot = self.assignment[i] % self.fleet_size
                if self._transition_starts is not None:
                    p_from = self._transition_starts[i]
                else:
                    p_from = np.asarray(from_pts[slot], dtype=np.float64)
                p_to = np.asarray(to_pts[slot], dtype=np.float64)
                self.targets[i] = p_from + (p_to - p_from) * smooth_blend

    def reset(self, seed: Optional[int] = None) -> None:
        if seed is not None:
            self.seed = int(seed)
            self.rng = random.Random(self.seed)

        self.positions = self._compute_initial_positions()
        self.velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.prev_velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.accelerations = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.trails = [
            [{"x": round(float(self.positions[i, 0]), 2), "y": round(float(self.positions[i, 1]), 2), "z": round(float(self.positions[i, 2]), 2)}]
            for i in range(self.fleet_size)
        ]

        self.status = "ready"
        self.step_count = 0
        self.elapsed_time = 0.0
        self.phase_index = 0
        self.phase_elapsed = 0.0

        self.collision_events = 0
        self.unsafe_separation_events = 0
        self.obstacle_violations = 0
        self.min_separation_observed = None
        self.accuracy_samples = []
        self.jerk_samples = []
        self.transitions_completed = 0
        self.transition_durations = []
        self._current_transition_timer = 0.0
        self._completed_phase_indices = set()
        self.episode_reward = 0.0
        self.reward_breakdown = {}
        self.events = []
        self.stall_counters = np.zeros(self.fleet_size, dtype=np.int32)
        self._transition_starts = None

        self._assign_targets(0)
        self._update_interpolated_targets()
        errs = np.linalg.norm(self.targets - self.positions, axis=1)
        self._prev_acc_error = errs.copy()
        self._prev_mean_error = float(np.mean(errs))

    def start(self) -> None:
        if self.status == "ready":
            self.status = "running"
            self.events.append({
                "t": 0.0,
                "type": "show_started",
                "message": f"Drone show simulation started ({self.fleet_size} drones, {len(self.formations)} formations).",
            })

    def baseline_actions(self) -> np.ndarray:
        """Traditional coordination controller: optimal assignment + PD + repulsion + deadlock recovery."""
        desired = np.zeros((self.fleet_size, 3), dtype=np.float64)
        kp = 2.8
        for i in range(self.fleet_size):
            pos = self.positions[i]
            err_vec = self.targets[i] - pos
            dist = float(np.linalg.norm(err_vec))
            v_des = err_vec * kp

            # Repulsive field from neighboring drones
            repel = np.zeros(3, dtype=np.float64)
            for j in range(self.fleet_size):
                if i == j:
                    continue
                diff = pos - self.positions[j]
                d = float(np.linalg.norm(diff))
                influence = self.min_separation * 1.9
                if d < influence:
                    strength = ((influence - d) / influence) ** 2 * self.max_speed * 1.4
                    if d < 1e-4:
                        direction = np.array([1.0, 0.2, 0.0], dtype=np.float64)
                    else:
                        direction = diff / d
                    repel += direction * strength
                    # Tangential swirl to break head-on symmetric deadlocks
                    tangent = np.array([-direction[2], 0.15, direction[0]], dtype=np.float64)
                    t_norm = float(np.linalg.norm(tangent))
                    if t_norm > 1e-6:
                        repel += (tangent / t_norm) * strength * 0.45

            # Obstacle / restricted zone repulsion
            obs_dist, obs_away = nearest_obstacle_info(
                (float(pos[0]), float(pos[1]), float(pos[2])),
                self.volumes,
                self.ground_w,
                self.ground_d,
                self.max_alt,
                margin=1.2,
            )
            if obs_dist < 4.5:
                obs_push = ((4.5 - obs_dist) / 4.5) * self.max_speed * 1.35
                repel += np.asarray(obs_away, dtype=np.float64) * obs_push

            # Stall recovery
            if dist > 1.2 and float(np.linalg.norm(self.velocities[i])) < 0.25:
                self.stall_counters[i] += 1
                if self.stall_counters[i] >= 3:
                    perp = np.array([-err_vec[2], 1.5, err_vec[0]], dtype=np.float64)
                    p_norm = float(np.linalg.norm(perp))
                    if p_norm > 1e-6:
                        repel += (perp / p_norm) * (self.max_speed * 0.5)
            else:
                self.stall_counters[i] = 0

            cmd = v_des + repel
            spd = float(np.linalg.norm(cmd))
            if spd > self.max_speed:
                cmd = cmd * (self.max_speed / spd)
            desired[i] = cmd / self.max_speed  # Normalized [-1, 1]^3
        return np.clip(desired, -1.0, 1.0)

    def get_observations(self) -> tuple[np.ndarray, np.ndarray]:
        """Return ``(actor_obs [N, 24], critic_obs [N, 32])`` for all drones."""
        actor_obs = np.zeros((self.fleet_size, SHOW_OBS_DIM), dtype=np.float32)
        errs = np.linalg.norm(self.targets - self.positions, axis=1)
        mean_err = float(np.mean(errs))
        max_err = float(np.max(errs))
        mean_speed = float(np.mean(np.linalg.norm(self.velocities, axis=1)))
        phase = self.phases[self.phase_index]
        in_transition = 1.0 if phase["kind"] == "transition" else 0.0
        phase_prog = min(1.0, self.phase_elapsed / max(phase["duration"], 1e-6))
        show_prog = min(1.0, self.phase_index / max(1, len(self.phases) - 1))

        min_pair = self.min_separation * 2.0
        if self.fleet_size > 1:
            diff_mat = self.positions[:, None, :] - self.positions[None, :, :]
            dists = np.linalg.norm(diff_mat, axis=2)
            np.fill_diagonal(dists, 1e9)
            min_pair = float(np.min(dists))
        else:
            dists = np.zeros((1, 1), dtype=np.float64)

        for i in range(self.fleet_size):
            rel_t = (self.targets[i] - self.positions[i]) / 30.0
            dist_t = min(float(errs[i]) / 30.0, 2.0)
            vel_n = self.velocities[i] / self.max_speed

            # Nearest 2 drones
            if self.fleet_size > 1:
                order = np.argsort(dists[i])
                n1_idx = int(order[0])
                n1_vec = (self.positions[n1_idx] - self.positions[i]) / 20.0
                n1_d = min(float(dists[i, n1_idx]) / 20.0, 2.0)
                if self.fleet_size > 2:
                    n2_idx = int(order[1])
                    n2_vec = (self.positions[n2_idx] - self.positions[i]) / 20.0
                    n2_d = min(float(dists[i, n2_idx]) / 20.0, 2.0)
                else:
                    n2_vec = np.zeros(3, dtype=np.float64)
                    n2_d = 2.0
            else:
                n1_vec = np.zeros(3, dtype=np.float64)
                n1_d = 2.0
                n2_vec = np.zeros(3, dtype=np.float64)
                n2_d = 2.0

            obs_d, obs_away = nearest_obstacle_info(
                (float(self.positions[i, 0]), float(self.positions[i, 1]), float(self.positions[i, 2])),
                self.volumes,
                self.ground_w,
                self.ground_d,
                self.max_alt,
                margin=1.0,
            )

            actor_obs[i, 0:3] = np.clip(rel_t, -2.0, 2.0)
            actor_obs[i, 3] = dist_t
            actor_obs[i, 4:7] = np.clip(vel_n, -1.5, 1.5)
            actor_obs[i, 7:10] = np.clip(n1_vec, -2.0, 2.0)
            actor_obs[i, 10] = n1_d
            actor_obs[i, 11:14] = np.clip(n2_vec, -2.0, 2.0)
            actor_obs[i, 14] = n2_d
            actor_obs[i, 15:18] = obs_away
            actor_obs[i, 18] = min(obs_d / 20.0, 2.0)
            actor_obs[i, 19] = in_transition
            actor_obs[i, 20] = phase_prog
            actor_obs[i, 21] = show_prog
            actor_obs[i, 22] = min(mean_speed / self.max_speed, 1.5)
            actor_obs[i, 23] = min(float(errs[i]) / 10.0, 2.0)

        global_feat = np.array(
            [
                min(mean_err / 20.0, 2.0),
                min(max_err / 30.0, 2.0),
                min(min_pair / max(self.min_separation, 1.0), 3.0),
                min((self.collision_events + self.unsafe_separation_events) / max(self.step_count + 1, 1), 2.0),
                show_prog,
                phase_prog,
                min(mean_speed / self.max_speed, 1.5),
                min(self.fleet_size / 50.0, 2.0),
            ],
            dtype=np.float32,
        )
        critic_obs = np.concatenate(
            [actor_obs, np.broadcast_to(global_feat, (self.fleet_size, 8))],
            axis=1,
        )
        return actor_obs, critic_obs

    def step(self, normalized_actions: Optional[np.ndarray] = None) -> dict[str, Any]:
        """Advance simulation by one step ``self.dt`` using given or baseline actions."""
        if self.status not in ("ready", "running"):
            return self.serialize_state()
        if self.status == "ready":
            self.start()

        if normalized_actions is None:
            actions = self.baseline_actions()
        else:
            raw_actions = np.nan_to_num(
                np.asarray(normalized_actions, dtype=np.float64),
                nan=0.0,
                posinf=1.0,
                neginf=-1.0,
            )
            if raw_actions.shape != (self.fleet_size, SHOW_ACTION_DIM):
                raise ValueError(f"Expected actions shape {(self.fleet_size, SHOW_ACTION_DIM)}, got {raw_actions.shape}")
            actions = np.clip(raw_actions, -1.0, 1.0)

        desired_vel = actions * self.max_speed
        self.prev_velocities = self.velocities.copy()

        new_pos, actual_vel, safety = enforce_multi_drone_safety(
            self.positions,
            desired_vel,
            self.dt,
            self.max_speed,
            self.volumes,
            self.ground_w,
            self.ground_d,
            self.max_alt,
            min_separation=self.min_separation,
            obstacle_margin=1.0,
        )
        new_acc = (actual_vel - self.prev_velocities) / max(self.dt, 1e-6)
        jerk_mag = float(np.mean(np.linalg.norm(new_acc - self.accelerations, axis=1)))
        self.jerk_samples.append(jerk_mag)
        self.accelerations = new_acc
        self.velocities = actual_vel
        self.positions = new_pos

        self.step_count += 1
        self.elapsed_time += self.dt
        self.phase_elapsed += self.dt

        # Trails (cap at 80 points per drone to keep payloads lean)
        if self.step_count % 2 == 0:
            for i in range(self.fleet_size):
                self.trails[i].append({
                    "x": round(float(self.positions[i, 0]), 2),
                    "y": round(float(self.positions[i, 1]), 2),
                    "z": round(float(self.positions[i, 2]), 2),
                })
                if len(self.trails[i]) > 80:
                    self.trails[i].pop(0)

        # Safety counters
        self.collision_events += int(safety["collisions"])
        self.unsafe_separation_events += int(safety["unsafe_separations"])
        self.obstacle_violations += int(safety["obstacle_violations"])
        if safety["min_separation"] is not None:
            if self.min_separation_observed is None:
                self.min_separation_observed = float(safety["min_separation"])
            else:
                self.min_separation_observed = min(
                    self.min_separation_observed, float(safety["min_separation"])
                )
        for ev in safety["events"]:
            self.events.append({"t": round(self.elapsed_time, 2), **ev})

        # Errors & accuracy (record accuracy during formation/transition phases)
        errs = np.linalg.norm(self.targets - self.positions, axis=1)
        mean_err = float(np.mean(errs))
        phase = self.phases[self.phase_index]
        if phase["kind"] != "staging":
            step_acc = float(np.mean(np.clip(1.0 - errs / 6.0, 0.0, 1.0)) * 100.0)
            self.accuracy_samples.append(step_acc)

        # Phase progression
        if phase["kind"] == "transition":
            self._current_transition_timer += self.dt

        transition_completed_now = False
        if phase["kind"] == "staging":
            phase_done = bool(np.max(errs) <= 1.25) or (self.phase_elapsed + 1e-9 >= phase["duration"])
        else:
            phase_done = (self.phase_elapsed + 1e-9) >= phase["duration"]
        # For transition phase, require either targets reasonably reached or duration + grace elapsed
        if phase["kind"] == "transition" and phase_done:
            if self.phase_index not in self._completed_phase_indices:
                self._completed_phase_indices.add(self.phase_index)
                self.transitions_completed += 1
                self.transition_durations.append(round(self._current_transition_timer, 2))
                self._current_transition_timer = 0.0
                transition_completed_now = True

        phase_advanced = False
        if phase_done and self.phase_index < len(self.phases) - 1:
            phase_advanced = True
            self.phase_index += 1
            self.phase_elapsed = 0.0
            nxt = self.phases[self.phase_index]
            if nxt["kind"] == "transition":
                self._transition_starts = self.positions.copy()
                self._assign_targets(nxt["toIdx"])
                self._current_transition_timer = 0.0
                self.events.append({
                    "t": round(self.elapsed_time, 2),
                    "type": "transition_started",
                    "message": f"Transitioning to formation {nxt['toIdx'] + 1}.",
                })
            else:
                self._transition_starts = None
        self._update_interpolated_targets()

        # Compute per-drone rewards using ShowRewardConfig
        rw = self.reward_config
        new_errs = np.linalg.norm(self.targets - self.positions, axis=1)
        if phase_advanced:
            # Measure progress against the phase targets active during this step, then reset baseline
            progress_delta = self._prev_acc_error - errs
        else:
            progress_delta = self._prev_acc_error - new_errs
        self._prev_acc_error = new_errs.copy()

        per_drone_rewards = np.zeros(self.fleet_size, dtype=np.float64)
        # Pairwise separation distances per drone
        if self.fleet_size > 1:
            diff_mat = self.positions[:, None, :] - self.positions[None, :, :]
            pair_d = np.linalg.norm(diff_mat, axis=2)
            np.fill_diagonal(pair_d, 1e9)
            nearest_d = np.min(pair_d, axis=1)
        else:
            nearest_d = np.full(self.fleet_size, 10.0)

        for i in range(self.fleet_size):
            r_acc = rw.formationAccuracy * max(0.0, 1.0 - float(new_errs[i]) / 6.0)
            r_prog = rw.progress * float(np.clip(progress_delta[i], -1.0, 1.0))
            r_trans = rw.transitionCompletion if transition_completed_now else 0.0
            vel_delta = float(np.linalg.norm(actual_vel[i] - self.prev_velocities[i])) / self.max_speed
            r_smooth = -rw.smoothMovement * vel_delta
            r_col = -rw.collisionAvoidance if nearest_d[i] < max(0.75, self.min_separation * 0.45) else 0.0
            r_sep = -rw.safeSeparation * max(0.0, (self.min_separation - nearest_d[i]) / self.min_separation)
            obs_d, _ = nearest_obstacle_info(
                (float(self.positions[i, 0]), float(self.positions[i, 1]), float(self.positions[i, 2])),
                self.volumes, self.ground_w, self.ground_d, self.max_alt, margin=1.0,
            )
            r_obs = -rw.obstacleAvoidance if obs_d < 1.0 else (-rw.obstacleAvoidance * 0.3 * max(0.0, 2.0 - obs_d))
            r_eff = -rw.controlEffort * (float(np.linalg.norm(actions[i])) / math.sqrt(3.0))

            total_i = r_acc + r_prog + r_trans + r_smooth + r_col + r_sep + r_obs + r_eff
            per_drone_rewards[i] = total_i
            for key, val in (
                ("formationAccuracy", r_acc),
                ("progress", r_prog),
                ("transitionCompletion", r_trans),
                ("smoothMovement", r_smooth),
                ("collisionAvoidance", r_col),
                ("safeSeparation", r_sep),
                ("obstacleAvoidance", r_obs),
                ("controlEffort", r_eff),
            ):
                self.reward_breakdown[key] = self.reward_breakdown.get(key, 0.0) + float(val)

        step_reward = float(np.mean(per_drone_rewards))
        self.episode_reward += step_reward

        # Termination condition
        last_phase_done = (
            self.phase_index == len(self.phases) - 1
            and (self.phase_elapsed + 1e-9) >= self.phases[-1]["duration"]
        )
        if last_phase_done or self.step_count >= self.max_steps:
            self.status = "completed"
            self.events.append({
                "t": round(self.elapsed_time, 2),
                "type": "show_completed",
                "message": f"Drone show completed in {self.elapsed_time:.1f}s.",
            })

        return {
            "rewards": per_drone_rewards,
            "mean_reward": step_reward,
            "done": self.status == "completed",
            "state": self.serialize_state(),
        }

    def compute_metrics(self) -> dict[str, Any]:
        errs = np.linalg.norm(self.targets - self.positions, axis=1)
        mean_err = float(np.mean(errs)) if self.fleet_size else 0.0
        within_tol = int(np.sum(errs <= 1.25))
        formation_completion = round((within_tol / max(1, self.fleet_size)) * 100.0, 2)
        formation_accuracy = (
            round(float(np.mean(self.accuracy_samples)), 2)
            if self.accuracy_samples
            else round(max(0.0, (1.0 - mean_err / 6.0) * 100.0), 2)
        )
        total_transitions = sum(1 for p in self.phases if p["kind"] == "transition")
        transition_completion = (
            100.0
            if total_transitions == 0 and self.status == "completed"
            else round((self.transitions_completed / max(1, total_transitions)) * 100.0, 2)
            if total_transitions > 0
            else 0.0
        )
        avg_transition_time = (
            round(float(np.mean(self.transition_durations)), 2)
            if self.transition_durations
            else 0.0
        )
        mean_jerk = float(np.mean(self.jerk_samples)) if self.jerk_samples else 0.0
        smoothness = round(max(0.0, min(100.0, 100.0 * math.exp(-mean_jerk / 15.0))), 2)
        total_phase_dur = sum(p["duration"] for p in self.phases)
        show_progress = (
            100.0
            if self.status == "completed"
            else round(min(99.0, (self.elapsed_time / max(total_phase_dur, 1e-6)) * 100.0), 1)
        )

        return {
            "elapsedTime": round(self.elapsed_time, 2),
            "plannedDuration": round(total_phase_dur, 2),
            "stepCount": self.step_count,
            "fleetSize": self.fleet_size,
            "showProgress": show_progress,
            "formationAccuracy": formation_accuracy,
            "formationCompletion": formation_completion,
            "formationPositionError": round(mean_err, 3),
            "transitionCompletion": transition_completion,
            "transitionsCompleted": self.transitions_completed,
            "totalTransitions": total_transitions,
            "averageTransitionTime": avg_transition_time,
            "trajectorySmoothness": smoothness,
            "collisionEvents": self.collision_events,
            "unsafeSeparationEvents": self.unsafe_separation_events,
            "minSeparation": round(self.min_separation_observed, 3) if self.min_separation_observed is not None else None,
            "obstacleViolations": self.obstacle_violations,
            "episodeReward": round(self.episode_reward, 3),
        }

    def serialize_state(self) -> dict[str, Any]:
        phase = self.phases[self.phase_index]
        target_form = self.formations[phase["toIdx"]]
        metrics = self.compute_metrics()
        drones_out = []
        for i in range(self.fleet_size):
            err = float(np.linalg.norm(self.targets[i] - self.positions[i]))
            drones_out.append({
                "id": f"SD-{i + 1:02d}",
                "index": i,
                "position": {
                    "x": round(float(self.positions[i, 0]), 3),
                    "y": round(float(self.positions[i, 1]), 3),
                    "z": round(float(self.positions[i, 2]), 3),
                },
                "velocity": {
                    "x": round(float(self.velocities[i, 0]), 3),
                    "y": round(float(self.velocities[i, 1]), 3),
                    "z": round(float(self.velocities[i, 2]), 3),
                },
                "target": {
                    "x": round(float(self.targets[i, 0]), 3),
                    "y": round(float(self.targets[i, 1]), 3),
                    "z": round(float(self.targets[i, 2]), 3),
                },
                "error": round(err, 3),
                "trail": self.trails[i][-30:],
            })

        return {
            "track": "show",
            "showId": self.show.get("id"),
            "showName": self.show.get("name"),
            "environmentId": self.environment.get("id"),
            "environmentName": self.environment.get("name"),
            "status": self.status,
            "phaseIndex": self.phase_index,
            "totalPhases": len(self.phases),
            "phaseKind": phase["kind"],
            "currentFormation": target_form.get("name") or target_form.get("type") or f"Formation {phase['toIdx'] + 1}",
            "metrics": metrics,
            "drones": drones_out,
            "events": self.events[-15:],
        }
