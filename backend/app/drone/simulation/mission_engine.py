"""Autonomous Mission simulation engine wrapping SAR engine for Baseline & RL experiments."""

from __future__ import annotations

import math
from typing import Any, Optional

import numpy as np

from app.drone.experiments.schemas import MissionRewardConfig
from app.drone.simulation.physics import (
    ObstacleVolume,
    enforce_multi_drone_safety,
    extract_obstacle_volumes,
    nearest_obstacle_info,
)
from app.drone.simulation.sar_engine import SearchAndRescueSimulation, _dist_2d, _dist_3d

MISSION_OBS_DIM = 24
MISSION_CRITIC_OBS_DIM = 32
MISSION_ACTION_DIM = 3


class MissionExperimentSimulation:
    """Mission simulation supporting both Traditional Baseline and PPO RL controllers.

    Reuses ``SearchAndRescueSimulation`` (NavigationGrid, A* pathfinding, search zones,
    sweep generation, and seeded target placement) while adding continuous multi-drone
    safety constraints, smoothness, path efficiency, and configurable reward calculation.
    """

    def __init__(
        self,
        mission: dict[str, Any],
        environment: dict[str, Any],
        *,
        seed: Optional[int] = None,
        max_steps: int = 240,
        dt: float = 0.25,
        reward_config: Optional[MissionRewardConfig] = None,
    ) -> None:
        mission_copy = dict(mission)
        if not mission_copy.get("id"):
            mission_copy["id"] = "mission_sim"
        if seed is not None:
            settings = dict(mission_copy.get("settings") or {})
            settings["seed"] = int(seed)
            mission_copy["settings"] = settings

        self.mission = mission_copy
        self.environment = environment
        self.seed = int((mission_copy.get("settings") or {}).get("seed", 42))
        self.max_steps = max(10, int(max_steps))
        self.dt = float(dt)
        self.reward_config = reward_config or MissionRewardConfig()

        self.sar = SearchAndRescueSimulation(mission_copy, environment)
        self.volumes: list[ObstacleVolume] = extract_obstacle_volumes(environment)
        self.fleet_size = len(self.sar.drone_order)
        self.max_speed = max(self.sar.cruise_speed, self.sar.search_speed, 2.0)

        self.velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.prev_velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.accelerations = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.jerk_samples: list[float] = []

        self.collision_events: int = 0
        self.unsafe_separation_events: int = 0
        self.obstacle_violations: int = 0
        self.min_separation_observed: Optional[float] = None
        self.total_waypoints: int = 0
        self.completed_waypoints: int = 0
        self.planned_optimal_distance: float = 0.0
        self.episode_reward: float = 0.0
        self.reward_breakdown: dict[str, float] = {}
        self.stall_counters = np.zeros(self.fleet_size, dtype=np.int32)
        self._prev_wp_dists = np.zeros(self.fleet_size, dtype=np.float64)

        self.reset(seed=self.seed)

    def reset(self, seed: Optional[int] = None) -> None:
        if seed is not None:
            self.seed = int(seed)
            settings = dict(self.mission.get("settings") or {})
            settings["seed"] = self.seed
            self.mission["settings"] = settings

        self.sar = SearchAndRescueSimulation(self.mission, self.environment)
        self.fleet_size = len(self.sar.drone_order)
        self.velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.prev_velocities = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.accelerations = np.zeros((self.fleet_size, 3), dtype=np.float64)
        self.jerk_samples = []
        self.collision_events = 0
        self.unsafe_separation_events = 0
        self.obstacle_violations = 0
        self.min_separation_observed = None
        self.completed_waypoints = 0
        self.episode_reward = 0.0
        self.reward_breakdown = {}
        self.stall_counters = np.zeros(self.fleet_size, dtype=np.int32)

        # Start SAR planning so initial waypoints & optimal path lengths are known
        self.sar.start()
        self.total_waypoints, self.planned_optimal_distance = self._estimate_total_plan()
        self._prev_wp_dists = self._current_wp_distances()

    def _estimate_total_plan(self) -> tuple[int, float]:
        wp_count = 0
        dist_sum = 0.0
        for did in self.sar.drone_order:
            drone = self.sar.drones[did]
            cur = (drone.start_position["x"], drone.start_position["y"], drone.start_position["z"])
            for zid in drone.zone_queue:
                zone = self.sar.zones.get(zid)
                if not zone or not zone.enabled:
                    continue
                entry = zone.sweep_points[0]
                transit = self.sar.nav_grid.find_path(cur[0], cur[2], entry[0], entry[1])
                for wx, wz in transit:
                    dist_sum += math.sqrt((wx - cur[0]) ** 2 + (self.sar.flight_altitude - cur[1]) ** 2 + (wz - cur[2]) ** 2)
                    cur = (wx, self.sar.flight_altitude, wz)
                    wp_count += 1
                for sx, sz in zone.sweep_points:
                    dist_sum += math.sqrt((sx - cur[0]) ** 2 + (self.sar.flight_altitude - cur[1]) ** 2 + (sz - cur[2]) ** 2)
                    cur = (sx, self.sar.flight_altitude, sz)
                    wp_count += 1
            if self.sar.return_home and drone.zone_queue:
                if math.hypot(drone.start_position["x"] - cur[0], drone.start_position["z"] - cur[2]) > 1.2:
                    ret = self.sar.nav_grid.find_path(cur[0], cur[2], drone.start_position["x"], drone.start_position["z"])
                    for wx, wz in ret:
                        dist_sum += math.sqrt((wx - cur[0]) ** 2 + (drone.start_position["y"] - cur[1]) ** 2 + (wz - cur[2]) ** 2)
                        cur = (wx, drone.start_position["y"], wz)
                        wp_count += 1
        return max(1, wp_count), max(1.0, dist_sum)

    def _positions_array(self) -> np.ndarray:
        arr = np.zeros((self.fleet_size, 3), dtype=np.float64)
        for i, did in enumerate(self.sar.drone_order):
            p = self.sar.drones[did].position
            arr[i] = [p["x"], p["y"], p["z"]]
        return arr

    def _current_target_point(self, idx: int) -> tuple[np.ndarray, float]:
        did = self.sar.drone_order[idx]
        drone = self.sar.drones[did]
        if drone.waypoints:
            wp = drone.waypoints[0]
            spd = self.sar.search_speed if wp.kind == "sweep" else self.sar.cruise_speed
            return np.array([wp.x, wp.y, wp.z], dtype=np.float64), spd
        p = drone.position
        return np.array([p["x"], p["y"], p["z"]], dtype=np.float64), 0.0

    def _current_wp_distances(self) -> np.ndarray:
        pos = self._positions_array()
        dists = np.zeros(self.fleet_size, dtype=np.float64)
        for i in range(self.fleet_size):
            tgt, spd = self._current_target_point(i)
            if spd > 0.0:
                dists[i] = float(np.linalg.norm(tgt - pos[i]))
        return dists

    def baseline_actions(self) -> np.ndarray:
        """Traditional SAR baseline: A* waypoint following + collision & obstacle avoidance."""
        pos = self._positions_array()
        actions = np.zeros((self.fleet_size, MISSION_ACTION_DIM), dtype=np.float64)

        for i, did in enumerate(self.sar.drone_order):
            drone = self.sar.drones[did]
            if drone.state in ("idle", "completed", "failed") or not drone.waypoints:
                continue
            tgt, spd = self._current_target_point(i)
            err = tgt - pos[i]
            dist = float(np.linalg.norm(err))
            if dist < 1e-6:
                continue
            v_des = (err / dist) * min(spd, max(1.0, dist / max(self.dt, 0.1)))

            # Repulsion from active neighbors
            repel = np.zeros(3, dtype=np.float64)
            for j, other_id in enumerate(self.sar.drone_order):
                if i == j:
                    continue
                other = self.sar.drones[other_id]
                if other.state in ("idle", "completed", "failed"):
                    continue
                diff = pos[i] - pos[j]
                d = float(np.linalg.norm(diff))
                influence = self.sar.min_separation * 1.65
                if d < influence:
                    strength = ((influence - d) / influence) ** 2 * spd * 1.2
                    direction = (diff / d) if d > 1e-4 else np.array([1.0, 0.3, 0.0], dtype=np.float64)
                    repel += direction * strength
                    if i > j:
                        repel += np.array([-direction[2], 0.5, direction[0]], dtype=np.float64) * (strength * 0.45)

            obs_d, obs_away = nearest_obstacle_info(
                (float(pos[i, 0]), float(pos[i, 1]), float(pos[i, 2])),
                self.volumes,
                self.sar.ground_w,
                self.sar.ground_d,
                self.sar.max_alt,
                margin=1.2,
            )
            if obs_d < 3.5:
                repel += np.asarray(obs_away, dtype=np.float64) * (((3.5 - obs_d) / 3.5) * spd * 1.25)

            cmd = v_des + repel
            cmd_norm = float(np.linalg.norm(cmd))
            if cmd_norm > spd:
                cmd = cmd * (spd / cmd_norm)
            actions[i] = np.clip(cmd / self.max_speed, -1.0, 1.0)
        return actions

    def get_observations(self) -> tuple[np.ndarray, np.ndarray]:
        """Return ``(actor_obs [N, 24], critic_obs [N, 32])`` for all drones."""
        pos = self._positions_array()
        actor_obs = np.zeros((self.fleet_size, MISSION_OBS_DIM), dtype=np.float32)

        if self.fleet_size > 1:
            diff_mat = pos[:, None, :] - pos[None, :, :]
            dists = np.linalg.norm(diff_mat, axis=2)
            np.fill_diagonal(dists, 1e9)
            min_pair = float(np.min(dists))
        else:
            dists = np.zeros((1, 1), dtype=np.float64)
            min_pair = self.sar.min_separation * 2.0

        metrics = self.sar._compute_metrics()
        mission_prog = metrics["missionProgress"] / 100.0
        cov_ratio = metrics["overallCoverage"] / 100.0
        zone_ratio = metrics["completedZones"] / max(1, metrics["totalZones"])
        tgt_ratio = metrics["targetsDetected"] / max(1, metrics["totalTargets"])
        active_ratio = metrics["activeDrones"] / max(1, metrics["totalDrones"])

        for i, did in enumerate(self.sar.drone_order):
            drone = self.sar.drones[did]
            tgt, _ = self._current_target_point(i)
            rel_wp = (tgt - pos[i]) / 30.0
            wp_dist = min(float(np.linalg.norm(tgt - pos[i])) / 30.0, 2.0)

            zone = self.sar.zones.get(drone.assigned_zone_id) if drone.assigned_zone_id else None
            if zone is not None:
                goal_pt = np.array([zone.position["x"], self.sar.flight_altitude, zone.position["z"]], dtype=np.float64)
            else:
                goal_pt = np.array([drone.start_position["x"], drone.start_position["y"], drone.start_position["z"]], dtype=np.float64)
            rel_goal = (goal_pt - pos[i]) / 50.0

            vel_n = self.velocities[i] / self.max_speed

            if self.fleet_size > 1:
                n_idx = int(np.argmin(dists[i]))
                n_vec = (pos[n_idx] - pos[i]) / 20.0
                n_d = min(float(dists[i, n_idx]) / 20.0, 2.0)
            else:
                n_vec = np.zeros(3, dtype=np.float64)
                n_d = 2.0

            obs_d, obs_away = nearest_obstacle_info(
                (float(pos[i, 0]), float(pos[i, 1]), float(pos[i, 2])),
                self.volumes,
                self.sar.ground_w,
                self.sar.ground_d,
                self.sar.max_alt,
                margin=1.2,
            )

            is_active = 0.0 if drone.state in ("idle", "completed", "failed") else 1.0
            is_searching = 1.0 if drone.state == "searching" else 0.0
            is_returning = 1.0 if drone.state == "returning" else 0.0
            rem_zones = len(drone.zone_queue) / max(1, len(self.sar.zone_order))

            actor_obs[i, 0:3] = np.clip(rel_wp, -2.0, 2.0)
            actor_obs[i, 3] = wp_dist
            actor_obs[i, 4:7] = np.clip(rel_goal, -2.0, 2.0)
            actor_obs[i, 7:10] = np.clip(vel_n, -1.5, 1.5)
            actor_obs[i, 10:13] = np.clip(n_vec, -2.0, 2.0)
            actor_obs[i, 13] = n_d
            actor_obs[i, 14:17] = obs_away
            actor_obs[i, 17] = min(obs_d / 20.0, 2.0)
            actor_obs[i, 18] = is_active
            actor_obs[i, 19] = is_searching
            actor_obs[i, 20] = is_returning
            actor_obs[i, 21] = drone.progress / 100.0
            actor_obs[i, 22] = mission_prog
            actor_obs[i, 23] = rem_zones

        global_feat = np.array(
            [
                cov_ratio,
                zone_ratio,
                tgt_ratio,
                min(min_pair / max(self.sar.min_separation, 1.0), 3.0),
                min((self.collision_events + self.unsafe_separation_events) / max(self.sar.step_count + 1, 1), 2.0),
                active_ratio,
                mission_prog,
                min(self.sar.step_count / max(self.max_steps, 1), 1.5),
            ],
            dtype=np.float32,
        )
        critic_obs = np.concatenate(
            [actor_obs, np.broadcast_to(global_feat, (self.fleet_size, 8))],
            axis=1,
        )
        return actor_obs, critic_obs

    def step(self, normalized_actions: Optional[np.ndarray] = None) -> dict[str, Any]:
        """Advance mission by one timestep using given actions or baseline."""
        if self.sar.status not in ("ready", "running"):
            return {
                "rewards": np.zeros(self.fleet_size, dtype=np.float64),
                "mean_reward": 0.0,
                "done": True,
                "state": self.serialize_state(),
            }
        if self.sar.status == "ready":
            self.sar.start()

        if normalized_actions is None:
            actions = self.baseline_actions()
        else:
            raw_actions = np.nan_to_num(
                np.asarray(normalized_actions, dtype=np.float64),
                nan=0.0,
                posinf=1.0,
                neginf=-1.0,
            )
            if raw_actions.shape != (self.fleet_size, MISSION_ACTION_DIM):
                raise ValueError(f"Expected actions shape {(self.fleet_size, MISSION_ACTION_DIM)}, got {raw_actions.shape}")
            actions = np.clip(raw_actions, -1.0, 1.0)

        prev_pos = self._positions_array()
        desired_vel = np.zeros((self.fleet_size, 3), dtype=np.float64)
        active_mask = np.zeros(self.fleet_size, dtype=bool)
        target_pts = np.zeros((self.fleet_size, 3), dtype=np.float64)
        pre_zones_done = sum(1 for z in self.sar.zones.values() if z.status == "completed")
        pre_targets = sum(1 for t in self.sar.targets if t["detected"])

        for i, did in enumerate(self.sar.drone_order):
            drone = self.sar.drones[did]
            if drone.state in ("idle", "completed", "failed"):
                target_pts[i] = prev_pos[i]
                continue
            if not drone.waypoints:
                self.sar._plan_next_task(drone)
            if drone.state in ("idle", "completed", "failed") or not drone.waypoints:
                target_pts[i] = prev_pos[i]
                continue
            active_mask[i] = True
            tgt, spd = self._current_target_point(i)
            target_pts[i] = tgt
            raw_v = actions[i] * self.max_speed
            raw_spd = float(np.linalg.norm(raw_v))
            if raw_spd > spd > 0.0:
                raw_v = raw_v * (spd / raw_spd)
            desired_vel[i] = raw_v

        self.prev_velocities = self.velocities.copy()
        new_pos, actual_vel, safety = enforce_multi_drone_safety(
            prev_pos,
            desired_vel,
            self.dt,
            self.max_speed,
            self.volumes,
            self.sar.ground_w,
            self.sar.ground_d,
            self.sar.max_alt,
            min_separation=self.sar.min_separation,
            obstacle_margin=1.2,
        )

        # Keep inactive drones stationary
        for i in range(self.fleet_size):
            if not active_mask[i]:
                new_pos[i] = prev_pos[i]
                actual_vel[i] = 0.0

        new_acc = (actual_vel - self.prev_velocities) / max(self.dt, 1e-6)
        jerk_mag = float(np.mean(np.linalg.norm(new_acc - self.accelerations, axis=1)))
        self.jerk_samples.append(jerk_mag)
        self.accelerations = new_acc
        self.velocities = actual_vel

        self.sar.elapsed_time += self.dt
        self.sar.step_count += 1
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
            self.sar.events.append({"t": round(self.sar.elapsed_time, 2), **ev})

        waypoints_captured = np.zeros(self.fleet_size, dtype=bool)
        moved_dists = np.zeros(self.fleet_size, dtype=np.float64)

        for i, did in enumerate(self.sar.drone_order):
            drone = self.sar.drones[did]
            if not active_mask[i]:
                continue
            prev_dict = dict(drone.position)
            nx, ny, nz = float(new_pos[i, 0]), float(new_pos[i, 1]), float(new_pos[i, 2])
            drone.position = {"x": nx, "y": ny, "z": nz}
            moved = _dist_3d(prev_dict, drone.position)
            moved_dists[i] = moved
            drone.distance_travelled += moved
            vx, vz = float(actual_vel[i, 0]), float(actual_vel[i, 2])
            if abs(vx) + abs(vz) > 0.05:
                drone.heading = math.atan2(vx, vz)

            drone._trail_accum += moved
            if drone._trail_accum >= 1.2:
                drone._trail_accum = 0.0
                drone.trail.append({k: round(v, 2) for k, v in drone.position.items()})
                if len(drone.trail) > 160:
                    drone.trail.pop(0)

            if drone.waypoints:
                wp = drone.waypoints[0]
                if wp.kind == "sweep":
                    drone.state = "searching"
                elif wp.kind == "return":
                    drone.state = "returning"
                else:
                    drone.state = "moving"

                spd = self.sar.search_speed if wp.kind == "sweep" else self.sar.cruise_speed
                capture_r = max(1.1, min(2.2, spd * self.dt * 1.15))
                dist_wp = math.sqrt((wp.x - nx) ** 2 + (wp.y - ny) ** 2 + (wp.z - nz) ** 2)
                if dist_wp <= capture_r:
                    waypoints_captured[i] = True
                    self.completed_waypoints += 1
                    drone.waypoints.pop(0)
                    if wp.kind == "sweep" and wp.zone_id:
                        zone = self.sar.zones[wp.zone_id]
                        zone.progress = round(min(99.0, (wp.sweep_index / max(1, wp.sweep_total)) * 100.0), 1)
                        drone.progress = zone.progress
                        self.sar._detect_targets_near(drone, zone)
                        if wp.sweep_index >= wp.sweep_total:
                            self.sar._complete_zone(drone, zone)
                    elif wp.kind == "return" and not drone.waypoints:
                        drone.position = dict(drone.start_position)
                        drone.state = "completed"
                        drone.progress = 100.0
                elif wp.kind == "sweep":
                    zone = self.sar.zones.get(wp.zone_id) if wp.zone_id else None
                    self.sar._detect_targets_near(drone, zone)

        # Check completion
        enabled_zones = [self.sar.zones[zid] for zid in self.sar.zone_order if self.sar.zones[zid].enabled]
        all_zones_done = all(z.status == "completed" for z in enabled_zones)
        assigned_drones_done = all(
            self.sar.drones[did].state in ("completed", "idle")
            for did in self.sar.drone_order
        )
        completed_now = False
        if all_zones_done and assigned_drones_done:
            for did in self.sar.drone_order:
                if self.sar.drones[did].state == "idle":
                    self.sar.drones[did].state = "completed"
                    self.sar.drones[did].progress = 100.0
            self.sar.status = "completed"
            completed_now = True
            self.sar.events.append({
                "t": round(self.sar.elapsed_time, 2),
                "type": "mission_completed",
                "message": f"Mission '{self.sar.mission_name}' completed in {self.sar.elapsed_time:.1f}s.",
            })
        elif self.sar.step_count >= self.max_steps:
            self.sar.status = "failed"
            self.sar.error_message = f"Reached max steps ({self.max_steps}) before mission completion."
            self.sar.events.append({
                "t": round(self.sar.elapsed_time, 2),
                "type": "mission_timeout",
                "message": self.sar.error_message,
            })

        # Compute per-drone rewards using MissionRewardConfig
        rw = self.reward_config
        post_zones_done = sum(1 for z in self.sar.zones.values() if z.status == "completed")
        post_targets = sum(1 for t in self.sar.targets if t["detected"])
        zone_gain = max(0, post_zones_done - pre_zones_done)
        tgt_gain = max(0, post_targets - pre_targets)

        cur_wp_dists = self._current_wp_distances()
        if self.fleet_size > 1:
            diff_mat = new_pos[:, None, :] - new_pos[None, :, :]
            pair_d = np.linalg.norm(diff_mat, axis=2)
            np.fill_diagonal(pair_d, 1e9)
            nearest_d = np.min(pair_d, axis=1)
        else:
            nearest_d = np.full(self.fleet_size, 10.0)

        per_drone_rewards = np.zeros(self.fleet_size, dtype=np.float64)
        for i in range(self.fleet_size):
            if not active_mask[i]:
                continue
            wp_progress = float(np.clip(self._prev_wp_dists[i] - cur_wp_dists[i], -2.0, 2.0))
            if waypoints_captured[i]:
                wp_progress += 1.2
            r_wp = rw.waypointProgress * wp_progress

            # Alignment with waypoint direction
            to_wp = target_pts[i] - prev_pos[i]
            to_wp_n = float(np.linalg.norm(to_wp))
            vel_n = float(np.linalg.norm(actual_vel[i]))
            align = float(np.dot(to_wp, actual_vel[i]) / (to_wp_n * vel_n)) if (to_wp_n > 1e-4 and vel_n > 1e-4) else 0.0
            r_nav = rw.navigationEfficiency * align

            r_dist = -rw.reducedTravelDistance * (moved_dists[i] / max(self.max_speed * self.dt, 1e-3)) * 0.25

            obs_d, _ = nearest_obstacle_info(
                (float(new_pos[i, 0]), float(new_pos[i, 1]), float(new_pos[i, 2])),
                self.volumes, self.sar.ground_w, self.sar.ground_d, self.sar.max_alt, margin=1.2,
            )
            r_obs = -rw.obstacleAvoidance if obs_d < 1.0 else (-rw.obstacleAvoidance * 0.25 * max(0.0, 2.0 - obs_d))
            r_col = -rw.collisionAvoidance if nearest_d[i] < max(0.75, self.sar.min_separation * 0.45) else 0.0
            r_sep = -rw.safeSeparation * max(0.0, (self.sar.min_separation - nearest_d[i]) / self.sar.min_separation)
            vel_delta = float(np.linalg.norm(actual_vel[i] - self.prev_velocities[i])) / self.max_speed
            r_smooth = -rw.smoothMovement * vel_delta

            r_comp = (
                (rw.missionCompletion if completed_now else 0.0)
                + rw.missionCompletion * 0.35 * zone_gain
                + rw.missionCompletion * 0.15 * tgt_gain
            )

            total_i = r_comp + r_wp + r_nav + r_dist + r_obs + r_col + r_sep + r_smooth
            per_drone_rewards[i] = total_i
            for key, val in (
                ("missionCompletion", r_comp),
                ("waypointProgress", r_wp),
                ("navigationEfficiency", r_nav),
                ("reducedTravelDistance", r_dist),
                ("obstacleAvoidance", r_obs),
                ("collisionAvoidance", r_col),
                ("safeSeparation", r_sep),
                ("smoothMovement", r_smooth),
            ):
                self.reward_breakdown[key] = self.reward_breakdown.get(key, 0.0) + float(val)

        self._prev_wp_dists = cur_wp_dists
        step_reward = float(np.mean(per_drone_rewards))
        self.episode_reward += step_reward

        return {
            "rewards": per_drone_rewards,
            "mean_reward": step_reward,
            "done": self.sar.status in ("completed", "failed"),
            "state": self.serialize_state(),
        }

    def compute_metrics(self) -> dict[str, Any]:
        sar_m = self.sar._compute_metrics()
        total_dist = round(
            sum(self.sar.drones[did].distance_travelled for did in self.sar.drone_order),
            2,
        )
        wp_pct = round(min(100.0, (self.completed_waypoints / max(1, self.total_waypoints)) * 100.0), 2)
        if self.sar.status == "completed":
            wp_pct = 100.0
            success_rate = 100.0
        else:
            success_rate = 0.0

        # Path efficiency: ratio of planned A* distance scaled by task completion vs actual distance
        progress_frac = max(0.0, sar_m["missionProgress"] / 100.0)
        if total_dist > 0.5 and progress_frac > 0.0:
            path_eff = round(
                min(100.0, (self.planned_optimal_distance * progress_frac / total_dist) * 100.0),
                2,
            )
        else:
            path_eff = 0.0

        mean_jerk = float(np.mean(self.jerk_samples)) if self.jerk_samples else 0.0
        smoothness = round(max(0.0, min(100.0, 100.0 * math.exp(-mean_jerk / 15.0))), 2)

        return {
            **sar_m,
            "executionTime": sar_m["elapsedTime"],
            "missionSuccessRate": success_rate,
            "taskCompletion": sar_m["missionProgress"],
            "waypointCompletion": wp_pct,
            "completedWaypoints": self.completed_waypoints,
            "totalWaypoints": self.total_waypoints,
            "totalDistance": total_dist,
            "plannedDistance": round(self.planned_optimal_distance, 2),
            "pathEfficiency": path_eff,
            "searchCoverage": sar_m["overallCoverage"],
            "collisionCount": self.collision_events,
            "unsafeSeparationEvents": self.unsafe_separation_events,
            "minSeparation": round(self.min_separation_observed, 3) if self.min_separation_observed is not None else None,
            "obstacleViolations": self.obstacle_violations,
            "trajectorySmoothness": smoothness,
            "energyConsumption": None,  # No battery/power model instrumented
            "episodeReward": round(self.episode_reward, 3),
        }

    def serialize_state(self) -> dict[str, Any]:
        base = self.sar.serialize_state()
        base["track"] = "mission"
        base["metrics"] = self.compute_metrics()
        base["environmentId"] = self.environment.get("id")
        base["environmentName"] = self.environment.get("name")
        return base
