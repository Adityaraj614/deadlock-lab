# DEADLOCK-LAB — Hospitality RL Stage 2A: Architecture & Design Specification

> **Status**: Design Specification Only (Stage 2A) — No RL environment, training code, checkpoints, or engine edits are implemented in this stage.
>
> **Audit Report Note**: The prompt referenced `HOSPITALITY_RL_ARCHITECTURE_AUDIT.md`. A repository-wide search confirmed that `HOSPITALITY_RL_ARCHITECTURE_AUDIT.md` is **not present** in the workspace. Accordingly, every architectural fact in this specification has been **directly verified from source files** in `backend/app/rl/`, `backend/app/hospitality/`, `backend/app/simulation/`, `backend/app/api/main.py`, `configs/hospitality_scenarios.yaml`, `experiments/rl_checkpoints/warehouse_ppo.json`, and `backend/tests/`.

---

## Epistemic Status Legend

Throughout this document, statements are categorized into four explicit labels:

- **[VERIFIED]**: Directly observed in existing repository source files, configs, or tests.
- **[PROPOSED]**: Recommended Stage 2 design decision for Hospitality RL.
- **[FUTURE CHANGE]**: Required code addition or extension to be implemented in Stages 2B–2F.
- **[UNRESOLVED]**: Open question or hyperparameter/product choice requiring stakeholder approval before Stage 2B/2C.

---

## 1. Executive Summary

Hospitality Lab models multi-agent service coordination in restaurants and hotels (`backend/app/hospitality/`). Unlike Warehouse Lab—where agents have static 1-to-1 goals and learn low-level 4-directional grid moves (`UP`, `DOWN`, `LEFT`, `RIGHT`, `WAIT`)—Hospitality Lab already possesses a strong deterministic spatial execution layer (`HospitalityEngine`) featuring space-time A* (`find_space_time_path`), `ReservationTable` conflict avoidance, polite idle-agent yielding, wait-for cycle detection, and 2-pass deadlock recovery using passing bays. Across all five predefined scenarios, the existing `FULL` and `DEADLOCK` strategies already achieve **100% request completion** (`test_hospitality_strategies.py`).

Meanwhile, the Warehouse PPO policy (`experiments/rl_checkpoints/warehouse_ppo.json`) demonstrates the pitfall of low-level grid action spaces in narrow bottlenecks: trained over 300 episodes on low-level movement, it achieved **75.0%** overall completion (**0.0%** on `narrow_corridor` and **50.0%** on `double_bay_corridor`) with high collision/deadlock counts.

Conversely, Hospitality Lab's current bottleneck is its **heuristic task dispatcher** (`HospitalityEngine.allocate_requests()`), which greedily assigns every pending request to an idle agent using raw Manhattan distance (ignoring walls), strict role preference without route/queue awareness, and zero visibility into station saturation, oncoming corridor congestion, or optimal deferral timing.

### Core Recommendation

1. **Action Paradigm — Centralized Sequential Pair-Assignment with Deferral (Approach C1)**:
   Keep `HospitalityEngine` authoritative for space-time path planning, station capacity/dwell, collision prevention, and deadlock recovery. Train RL as a **coordinated request-assignment and dispatch timing policy** using a single masked `Discrete(MAX_AGENTS * MAX_REQUESTS + 1)` = `Discrete(73)` action space over `(agent_slot, request_slot)` pairs plus a `DEFER` (`72`) action, executed as an intra-step micro-decision loop before each `HospitalityEngine.step()`.
2. **Algorithm & Network Compatibility**:
   Reuse the custom PyTorch CTDE `ActorCritic`, `RolloutBuffer`, and `resolve_device` from `backend/app/rl/ppo.py` unchanged. Instantiate a **separate Hospitality-specific model** (`obs_dim = 810`, `critic_obs_dim = 822`, `action_dim = 73`, `hidden_dim = 256`) stored separately under `experiments/hospitality_rl_checkpoints/`.
3. **Engine Integration**:
   Add `"rl"` as a fifth `HospitalityStrategy` value alongside `full`, `priority`, `reservation`, and `deadlock`, routing `rl` through `HospitalityEngine`'s full spatial safety pipeline (`use_reservation = True`, `use_deadlock_recovery = True`, `use_priority = True`) while replacing heuristic `allocate_requests()` with RL-driven `assign_request()`.

---

## 2. Verified Existing Architecture

### 2.1 Hospitality Simulation Engine (`backend/app/hospitality/`)

**[VERIFIED]** All facts below were inspected in `models.py`, `engine.py`, `planner.py`, `session.py`, `scenario_loader.py`, `router.py`, and `configs/hospitality_scenarios.yaml`:

- **Strategies (`HospitalityStrategy`)**: `full`, `priority`, `reservation`, `deadlock`.
- **Facility Types (`FacilityType`)**: `restaurant`, `hotel`.
- **Domain Entities (`models.py`)**:
  - `ServiceAgent`: `id`, `name`, `role`, `x`, `y`, `home_x`, `home_y`, `priority` ($\ge 1$, lower = higher priority), `status` (`idle`, `moving`, `serving`, `delivering`, `waiting`, `deadlocked`, `completed`), `phase` (`idle`, `to_station`, `at_station`, `to_target`), `assigned_request_id`, `carrying_label`, `dwell_remaining`, `yield_cooldown`, `planned_path`, `steps_moved`, `steps_waiting`.
  - `CustomerRequest`: `id`, `label`, `request_type`, `target_id`, `station_id`, `priority` ($\ge 1$), `effective_priority` (`Optional[float]`), `created_step` ($\ge 0$), `status` (`pending`, `assigned`, `picking_up`, `delivering`, `completed`), `assigned_agent_id`, `started_step`, `completed_step`.
  - `ResourceStation`: `id`, `code`, `name`, `kind`, `x`, `y`, `capacity` ($\ge 1$), `dwell_steps` ($\ge 1$), `active_agent_ids`, `queue_agent_ids`, `total_served`.
  - `ServiceTarget`: `id`, `label`, `kind`, `x`, `y`.
  - `PassingBay`: `x`, `y`, `label`.
  - `HospitalityObstacle`: `id`, `kind`, `label`, `x`, `y`.
  - `WaitForEdge`: `from_id`, `to_id`, `from_pos`, `to_pos`.
  - `YieldAction`: `agent_id`, `from_pos`, `to_pos`, `reason`, `used_passing_bay`.
  - `CongestionSpot`: `x`, `y`, `count` (populated into `state.hotspots` when `_congestion_counts[coord] >= 3`).
  - `HospitalityMetrics`: `total_steps`, `requests_completed`, `total_requests`, `completion_rate`, `avg_service_time`, `waiting_agents`, `blocked_agents`, `waiting_steps`, `blocked_events`, `resource_waits`, `deadlocks_detected`, `deadlock_incidents`, `deadlock_steps`, `recovery_attempts`, `successful_recoveries`, `collisions_prevented`, `total_path_length`, `agent_utilization`, `active_agent_steps`, `execution_time`.

- **Role Affinity (`engine.py:31-53`)**:
  `ROLE_AFFINITY` maps 8 lowercased agent roles (`concierge`, `room service`, `housekeeping`, `porter`, `busser`, `server`, `lead server`, `runner`) to sets of station IDs/kinds and request types. Note that `server`, `lead server`, and `runner` share the identical affinity set `{"kitchen", "bar", "food delivery", "vip order", "priority food", "drink service"}`. `is_role_specialist(agent, req, station)` returns `True` if the role is unknown or shares any token with `{station.id, station.kind, req.request_type}`.

- **Timestep Execution Pipeline (`HospitalityEngine.step()`, `engine.py:591-1068`)**:
  1. **Request Allocation (`allocate_requests()`)**: Computes `effective_priority = max(0.0, priority - age / 6.0)` (`AGING_INTERVAL_STEPS = 6`) for pending requests with `created_step <= current_step`, sorts by `(effective_priority, created_step, id)`, and greedily assigns each to the best idle agent sorted by `(0 if specialist else 1, manhattan(agent, station) + manhattan(station, target), agent.priority, agent.id)`.
  2. **Station Dwell & Cooldowns**: Decrements `yield_cooldown`; clears `station.queue_agent_ids`; decrements `dwell_remaining` for `at_station` agents, transitioning completed dwells to `phase = "to_target"`, `req.status = "delivering"`, and incrementing `station.total_served`.
  3. **Space-Time Path Planning & Station Docking**:
     - Builds `ReservationTable` (`max_time = current_step + 64`) when `strategy in ("full", "reservation")`.
     - Agents in `to_station` attempt `_enter_station_if_ready()`, supporting parallel docking on adjacent walkable tiles when `station.capacity > 1`.
     - Plans paths via `find_space_time_path()` (`max_time_horizon=48`, `horizon=8` reservation) avoiding hard obstacles and stationary serving cells, with soft penalty (`+12` for `t <= 8`) on parked idle agents at home.
  4. **Conflict Arbitration**: Resolves vertex conflicts, head-on swaps, and occupied-stationary propagation.
  5. **Polite Idle-Agent Yielding**: Decoupled from deadlock mode; idle unassigned blockers with `yield_cooldown == 0` step into adjacent free cells (preferring `passing_bays`).
  6. **Deadlock Detection & 2-Pass Recovery**: Calls `detect_wait_for_cycles()` (including head-on pairs and stalled shared-destination contenders). When `strategy in ("full", "deadlock")`, `_recover_from_deadlock()` attempts Pass 1 (1-step lateral/passing-bay yield), Pass 2A (2-step chain yield), and Pass 2B (2-step corridor retreat), with scaled cooldown `max(3, min(8, narrow_cells + dist + 1))`.
  7. **Movement, Delivery Completion & Termination**: Updates agent coordinates/metrics; completes deliveries when `to_target` agents reach `(target.x, target.y)`; checks termination (`completed`, `max_steps_reached`, or `deadlocked` when `not use_deadlock_recovery`).

### 2.2 Predefined Hospitality Scenarios (`configs/hospitality_scenarios.yaml`)

| Scenario ID | Facility | Grid | Bays | Stations (`cap`, `dwell`) | Targets | Agents (Roles) | Initial Reqs (`created_step`) |
|---|---|---|---|---|---|---|---|
| `bistro_narrow_aisle` | `restaurant` | `9x9` | 1 | 2: `kitchen`(1,2), `bar`(1,1) | 4 | 2 (`Server`, `Server`) | 4 (`0, 0, 1, 2`) |
| `busy_dining_hall` | `restaurant` | `12x10` | 1 | 3: `kitchen`(2,2), `bar`(1,2), `dish`(1,1) | 6 | 4 (`Server`, `Server`, `Runner`, `Busser`) | 6 (`0, 0, 0, 0, 2, 3`) |
| `kitchen_rush_hour` | `restaurant` | `12x12` | 1 | 3: `kitchen`(1,2), `bar`(1,1), `dish`(1,1) | 6 | 4 (`Lead Server`, `Server`, `Runner`, `Runner`) | 8 (`0, 0, 0, 0, 1, 2, 3, 4`) |
| `hotel_corridor_crossing` | `hotel` | `11x7` | 1 | 2: `elevator`(1,2), `linen`(1,2) | 4 | 2 (`Room Service`, `Housekeeping`) | 4 (`0, 0, 2, 3`) |
| `grand_hotel_atrium` | `hotel` | `14x11` | 2 | 3: `front_desk`(1,1), `elevator`(2,2), `linen`(1,2) | 6 | 4 (`Concierge`, `Room Service`, `Housekeeping`, `Porter`) | 6 (`0, 0, 0, 1, 2, 3`) |

### 2.3 Verified Limitations of Existing Greedy Dispatch (`allocate_requests()`)

**[VERIFIED]** From `engine.py:223-268`:
1. **Wall-blind Manhattan distance**: Distance scoring sums `manhattan(agent, station) + manhattan(station, target)`, ignoring walls/counters (`kitchen_rush_hour` islands, `hotel_corridor_crossing` walls, `grand_hotel_atrium` front desk/walls).
2. **Station queue blindness**: Assigns idle agents immediately even if the destination `ResourceStation` has `capacity=1`, is currently occupied, and already has other `to_station` agents en route—inducing unnecessary corridor traffic and `resource_waits`.
3. **Rigid zero-deferral specialist rule**: Always sends a specialist regardless of detour cost, and cannot hold a request for 1–2 steps when a much closer/better-positioned specialist is finishing a delivery nearby.
4. **No congestion or deadlock anticipation**: Dispatches simultaneous requests across single-lane corridors without staging or interleaving.

### 2.4 Warehouse RL Architecture (`backend/app/rl/`)

**[VERIFIED]** Inspected in `ppo.py`, `env.py`, `service.py`, `router.py`, `benchmark.py`, `results.py`, and `test_rl_integration.py`:
- **PPO (`ppo.py`)**: Custom PyTorch CTDE `ActorCritic` (2-layer `Tanh` MLP with orthogonal init, `Categorical(logits)` with `action_mask` applied via `masked_fill(~action_mask, -1e9)`), `RolloutBuffer` (per-trajectory GAE), `PPOConfig`, `PPOTrainer`, `RLPolicyRunner`, `save_checkpoint` / `load_checkpoint` (atomic `.pt` + `.json`), `evaluate_policy`, `resolve_device`.
- **Environment (`env.py`)**: `WarehouseRLEnv(gym.Env)` with `OBS_DIM = 251`, `CRITIC_OBS_DIM = 259`, `ACTION_LIST` (5 discrete movement actions), `StateObservationHelper`, `step_multi()` wrapping `MultiAgentExecutor.execute_policy_step()`.
- **Service & API (`service.py`, `router.py`, `benchmark.py`)**: `RLService` (background training thread, checkpoint directory `experiments/rl_checkpoints/`), FastAPI endpoints `/api/rl/*`, `SimulationSession` integration (`policy_mode == "rl"`).
- **Important Dependency Guard (`test_hospitality_api.py:14-22`)**: Existing Hospitality API tests explicitly guard against `ModuleNotFoundError: No module named 'gymnasium'` when importing `app.main`. Therefore, non-RL Hospitality modules (`router.py`, `session.py`, `engine.py`) must **not** unconditionally import `gymnasium` or `torch` at module import time.

---

## 3. Reusable Warehouse RL Components

| Component | Source Location | Status | Reuse Strategy for Hospitality RL |
|---|---|---|---|
| `ActorCritic` | `app/rl/ppo.py:67-137` | **[VERIFIED]** | **Direct reuse** via import. Constructor already parameterizes `obs_dim`, `action_dim`, `hidden_dim`, `critic_obs_dim`, and `get_action_and_value()` supports `action_mask` and `critic_obs`. |
| `RolloutBuffer` | `app/rl/ppo.py:169-245` | **[VERIFIED]** | **Direct reuse** via import. `add_trajectory()` computes GAE for any `obs`, `critic_obs`, `mask`, `action` tuple sequence. |
| `resolve_device`, `_atomic_write_text`, `_atomic_torch_save`, `_sanitize_model_name` | `app/rl/ppo.py` | **[VERIFIED]** | **Direct reuse** (or thin local wrappers for atomic I/O) without modifying `app/rl/ppo.py`. |
| `PPOConfig`, `PPOTrainer`, `save_checkpoint`, `load_checkpoint`, `evaluate_policy` | `app/rl/ppo.py` | **[VERIFIED]** | **Pattern reuse, separate implementation**. Warehouse versions hardcode `WarehouseRLEnv`, `OBS_DIM=251`, `ACTION_LIST`, and `experiments/rl_checkpoints/`. Hospitality needs `HospitalityPPOTrainer`, `HospitalityPPOConfig`, and domain-tagged checkpoints. |
| `WarehouseRLEnv`, `StateObservationHelper` | `app/rl/env.py` | **[VERIFIED]** | **Do not reuse directly**. Tightly coupled to `SimulationState`, 5 low-level grid actions, and `MultiAgentExecutor`. |
| `RLService`, `router.py`, `benchmark.py`, `results.py` | `app/rl/` | **[VERIFIED]** | **Pattern reuse, separate Hospitality modules**. Keeps Warehouse checkpoints, results (`experiments/rl_results.json`), and `/api/rl/*` endpoints 100% isolated. |

---

## 4. Proposed Hospitality RL Architecture

**[PROPOSED]** The Hospitality RL subsystem lives under `backend/app/hospitality/rl/`, completely decoupled from Warehouse RL at runtime and storage while reusing the core PyTorch PPO primitives from `app/rl/ppo.py`.

```mermaid
flowchart TB
    subgraph API["FastAPI Layer"]
        HR["/api/hospitality/* (existing + strategy='rl')"]
        HRLR["/api/hospitality/rl/* (train, models, eval, benchmark)"]
    end

    subgraph SessionLayer["Session & Inference Layer"]
        HS["HospitalitySession (engine + replay)"]
        HPR["HospitalityPolicyRunner (lazy-loaded when strategy='rl')"]
        HSVC["HospitalityRLService (jobs, checkpoint registry)"]
    end

    subgraph CoreSim["Authoritative Simulation Core (Unchanged Safety)"]
        HE["HospitalityEngine\n- refresh_pending_priorities()\n- assign_request(agent_id, req_id)\n- step() [dwell, Space-Time A*, ReservationTable,\n  conflicts, idle yield, deadlock recovery]"]
    end

    subgraph RLLayer["Hospitality RL Package (app/hospitality/rl/)"]
        HENV["HospitalityRLEnv (gym.Env)"]
        HOBS["HospitalityObservationBuilder (810 / 822)"]
        HACT["ActionSpace & Masking (Discrete 73)"]
        HREW["HospitalityRewardCalculator"]
        HTRN["HospitalityPPOTrainer"]
    end

    subgraph SharedPPO["Shared PyTorch Primitives (app/rl/ppo.py - Unmodified)"]
        AC["ActorCritic (CTDE MLP + Action Mask)"]
        RB["RolloutBuffer (GAE)"]
    end

    subgraph Storage["Isolated Persistence"]
        CKPT["experiments/hospitality_rl_checkpoints/*.pt + .json"]
        RES["experiments/hospitality_rl_results.json"]
    end

    HR --> HS
    HS -->|strategy='rl'| HPR
    HPR --> HE
    HS --> HE
    HRLR --> HSVC
    HSVC --> HTRN
    HSVC --> CKPT
    HRLR --> RES
    HTRN --> HENV
    HTRN --> AC
    HTRN --> RB
    HENV --> HE
    HENV --> HOBS
    HENV --> HACT
    HENV --> HREW
    HPR --> AC
    HPR --> HOBS
    HPR --> HACT
```

### Key Architectural Invariants

1. **Engine Authority**: `HospitalityEngine` remains 100% responsible for movement legality, station capacity/dwell, `ReservationTable`, collision arbitration, idle-agent yielding, wait-for cycle detection, and 2-pass deadlock recovery.
2. **Strategy Isolation**: All four existing strategies (`full`, `priority`, `reservation`, `deadlock`) retain identical behavior and deterministic execution. Adding `rl` as a fifth `HospitalityStrategy` value routes spatial execution through the `full` safety stack while delegating request assignment to RL.
3. **Checkpoint Separation**: Hospitality checkpoints are stored in `experiments/hospitality_rl_checkpoints/` with explicit `domain: "hospitality"` and `schema_version` fields, never mixed with `experiments/rl_checkpoints/`.
4. **Lazy Dependency Loading**: Importing `app.hospitality.router` or `app.hospitality.session` never imports `torch` or `gymnasium` unless `strategy="rl"` or `/api/hospitality/rl/*` is invoked.

---

## 5. Observation Space Specification

**[PROPOSED]** Fixed-size padded vector representation enabling one unified Hospitality policy across all 5 scenarios (2–4 agents, 2–3 stations, 4–8+ requests, 9×9 to 14×11+ grids) and randomized variants.

### 5.1 Capacity Constants & Padding Policy

| Constant | Value | Verified Scenario Max | Headroom Rationale |
|---|---:|---:|---|
| `MAX_AGENTS` | **6** | 4 (`busy_dining_hall`, `kitchen_rush_hour`, `grand_hotel_atrium`) | Supports 5–6 agent randomized stress tests without checkpoint incompatibility. |
| `MAX_REQUESTS` | **12** | 8 (`kitchen_rush_hour`) | Holds up to 12 **concurrent released, non-completed** requests (`created_step <= current_step` and `status != "completed"`). Completed requests vacate slots; overflow (>12) queues into a staging buffer and sets `overflow_pending_flag`. |
| `MAX_STATIONS` | **4** | 3 (`busy_dining_hall`, `kitchen_rush_hour`, `grand_hotel_atrium`) | Supports up to 4 distinct resource stations. |

**Slot Stability & Ordering Rules**:
- **Agents (`0..5`)**: Ordered by appearance in `state.agents` (stable across episode). Padded slots (`idx >= len(state.agents)`) have `present = 0.0` and all features `0.0` (distance features set to `1.0` or masked by `present = 0.0`; setting all padded features to `0.0` with `present = 0.0` is cleaner and unambiguous).
- **Stations (`0..3`)**: Ordered by appearance in `state.stations` (stable across episode).
- **Requests (`0..11`)**: **Persistent slot table** within an episode. Released non-completed requests occupy the lowest available slot index (`0..11`) and retain that slot until `status == "completed"`, preventing action-index jitter across consecutive micro-steps.
- **No Future Peeking in Actor**: Requests with `req.created_step > state.current_step` are **excluded** from Actor request slots and Actor global counts so training behavior matches live dynamic `inject_request()`.

### 5.2 Actor Observation Vector (`OBS_DIM = 810`, `float32`, clipped to `[0.0, 1.0]`)

#### Block A — Agent Features (`6 × 26 = 156` floats)

| Offset | Feature Name | Normalization / Encoding | Data Source |
|---:|---|---|---|
| 0 | `present` | `1.0` if real agent else `0.0` | `len(state.agents)` **[VERIFIED]** |
| 1 | `x_norm` | `agent.x / max(w - 1, 1)` | `ServiceAgent.x` **[VERIFIED]** |
| 2 | `y_norm` | `agent.y / max(h - 1, 1)` | `ServiceAgent.y` **[VERIFIED]** |
| 3..8 | `role_group_onehot` | 6-dim canonical role group: `server_family` (`server`/`lead server`/`runner`), `busser`, `concierge`, `room_service`, `housekeeping`, `porter` | `ServiceAgent.role` + `ROLE_AFFINITY` **[VERIFIED]** |
| 9..12 | `phase_onehot` | `idle`, `to_station`, `at_station`, `to_target` | `ServiceAgent.phase` **[VERIFIED]** |
| 13 | `status_waiting` | `1.0` if `agent.status == "waiting"` else `0.0` | `ServiceAgent.status` **[VERIFIED]** |
| 14 | `status_deadlocked` | `1.0` if `agent.status == "deadlocked"` else `0.0` | `ServiceAgent.status` **[VERIFIED]** |
| 15 | `has_assignment` | `1.0` if `agent.assigned_request_id is not None` else `0.0` | `ServiceAgent.assigned_request_id` **[VERIFIED]** |
| 16 | `assigned_req_prio_norm` | `min(req.priority / 5.0, 1.0)` if assigned else `0.0` | `CustomerRequest.priority` **[VERIFIED]** |
| 17 | `consec_wait_norm` | `min(consec_wait_steps / 10.0, 1.0)` | Tracked in `HospitalityObservationBuilder` **[FUTURE CHANGE]** |
| 18 | `cum_wait_norm` | `min(agent.steps_waiting / max(max_steps, 1), 1.0)` | `ServiceAgent.steps_waiting` **[VERIFIED]** |
| 19 | `moved_last_step` | `1.0` if `(x, y) != prev_pos` else `0.0` | Tracked in `HospitalityObservationBuilder` **[FUTURE CHANGE]** |
| 20 | `dwell_remaining_norm` | `min(agent.dwell_remaining / 5.0, 1.0)` | `ServiceAgent.dwell_remaining` **[VERIFIED]** |
| 21 | `yield_cooldown_norm` | `min(agent.yield_cooldown / 8.0, 1.0)` | `ServiceAgent.yield_cooldown` **[VERIFIED]** |
| 22 | `astar_to_dest_norm` | `min(astar_dist(pos, dest_or_home) / max(w + h, 1), 1.0)` | Cached static BFS/A* map **[FUTURE CHANGE]** |
| 23 | `in_wait_for_cycle` | `1.0` if `agent.id in state.deadlock_cycle_ids` else `0.0` | `HospitalityState.deadlock_cycle_ids` **[VERIFIED]** |
| 24 | `nearest_agent_dist_norm` | `min(min_manhattan_other / max(w + h, 1), 1.0)` (`0.0` if padded) | `state.agents` **[VERIFIED]** |
| 25 | `nearest_bay_dist_norm` | `min(min_manhattan_bay / max(w + h, 1), 1.0)` (`1.0` if no bays) | `state.passing_bays` **[VERIFIED]** |

#### Block B — Request Features (`12 × 25 = 300` floats)

| Offset | Feature Name | Normalization / Encoding | Data Source |
|---:|---|---|---|
| 0 | `present` | `1.0` if active released slot occupied else `0.0` | Active slot table **[FUTURE CHANGE]** |
| 1 | `priority_norm` | `min(req.priority / 5.0, 1.0)` | `CustomerRequest.priority` **[VERIFIED]** |
| 2 | `effective_priority_norm` | `min((req.effective_priority or req.priority) / 5.0, 1.0)` | `CustomerRequest.effective_priority` **[VERIFIED + refresh hook]** |
| 3 | `age_norm` | `min(max(0, current_step - req.created_step) / max(max_steps, 1), 1.0)` | `current_step`, `req.created_step` **[VERIFIED]** |
| 4..7 | `status_onehot` | `pending`, `assigned`, `picking_up`, `delivering` | `CustomerRequest.status` **[VERIFIED]** |
| 8 | `station_x_norm` | `station.x / max(w - 1, 1)` | `ResourceStation.x` **[VERIFIED]** |
| 9 | `station_y_norm` | `station.y / max(h - 1, 1)` | `ResourceStation.y` **[VERIFIED]** |
| 10 | `target_x_norm` | `target.x / max(w - 1, 1)` | `ServiceTarget.x` **[VERIFIED]** |
| 11 | `target_y_norm` | `target.y / max(h - 1, 1)` | `ServiceTarget.y` **[VERIFIED]** |
| 12 | `station_to_target_astar_norm` | `min(astar_dist(station, target) / max(w + h, 1), 1.0)` | Cached static BFS/A* map **[FUTURE CHANGE]** |
| 13 | `is_assigned` | `1.0` if `req.assigned_agent_id is not None` else `0.0` | `CustomerRequest.assigned_agent_id` **[VERIFIED]** |
| 14 | `specialist_idle_frac` | `idle_specialists_for_req / max(len(state.agents), 1)` | `is_role_specialist()` **[VERIFIED]** |
| 15..18 | `station_slot_onehot` | 4-dim one-hot linking request to station slot `0..3` | `req.station_id` **[VERIFIED]** |
| 19..24 | `assigned_agent_onehot` | 6-dim one-hot linking request to agent slot `0..5` (all `0.0` if unassigned) | `req.assigned_agent_id` **[VERIFIED]** |

#### Block C — Station Features (`4 × 12 = 48` floats)

| Offset | Feature Name | Normalization / Encoding | Data Source |
|---:|---|---|---|
| 0 | `present` | `1.0` if real station else `0.0` | `len(state.stations)` **[VERIFIED]** |
| 1 | `x_norm` | `station.x / max(w - 1, 1)` | `ResourceStation.x` **[VERIFIED]** |
| 2 | `y_norm` | `station.y / max(h - 1, 1)` | `ResourceStation.y` **[VERIFIED]** |
| 3 | `capacity_norm` | `min(station.capacity / 4.0, 1.0)` | `ResourceStation.capacity` **[VERIFIED]** |
| 4 | `occupancy_ratio` | `len(station.active_agent_ids) / max(station.capacity, 1)` | `ResourceStation.active_agent_ids` **[VERIFIED]** |
| 5 | `spare_capacity_flag` | `1.0` if `len(active_agent_ids) < capacity` else `0.0` | `ResourceStation` **[VERIFIED]** |
| 6 | `queue_len_norm` | `min(len(station.queue_agent_ids) / 6.0, 1.0)` | `ResourceStation.queue_agent_ids` **[VERIFIED]** |
| 7 | `inbound_committed_norm` | `min(inbound_to_station_count / 6.0, 1.0)` | Derived from `to_station` agents **[VERIFIED]** |
| 8 | `dwell_steps_norm` | `min(station.dwell_steps / 5.0, 1.0)` | `ResourceStation.dwell_steps` **[VERIFIED]** |
| 9 | `max_active_dwell_rem_norm` | `min(max(agent.dwell_remaining at station) / 5.0, 1.0)` | `ServiceAgent.dwell_remaining` **[VERIFIED]** |
| 10 | `pending_demand_norm` | `min(pending_reqs_for_station / 12.0, 1.0)` | Released pending requests **[VERIFIED]** |
| 11 | `total_served_norm` | `min(station.total_served / 12.0, 1.0)` | `ResourceStation.total_served` **[VERIFIED]** |

#### Block D — Pairwise Agent-Request Coordination Features (`6 × 12 × 4 = 288` floats)

Aligned 1-to-1 with the 72 `(agent_slot, request_slot)` action indices:

| Offset | Feature Name | Normalization / Encoding | Data Source |
|---:|---|---|---|
| 0 | `pair_feasible` | `1.0` if `agent[a]` idle/unassigned and `req[r]` pending/released else `0.0` | `ServiceAgent`, `CustomerRequest` **[VERIFIED]** |
| 1 | `is_specialist` | `1.0` if `is_role_specialist(agent[a], req[r], station)` else `0.0` (`0.0` if padded) | `is_role_specialist()` **[VERIFIED]** |
| 2 | `astar_agent_to_station_norm` | `min(astar_dist(agent[a], station) / max(w + h, 1), 1.0)` (`0.0` if padded) | Cached static BFS/A* map **[FUTURE CHANGE]** |
| 3 | `astar_total_trip_norm` | `min((d(agent, station) + d(station, target)) / (2 * max(w + h, 1)), 1.0)` (`0.0` if padded) | Cached static BFS/A* map **[FUTURE CHANGE]** |

#### Block E — Global & Environment Context (`18` floats)

| Offset | Feature Name | Normalization / Encoding | Data Source |
|---:|---|---|---|
| 0 | `step_progress` | `current_step / max(max_steps, 1)` | `HospitalityState` **[VERIFIED]** |
| 1 | `remaining_steps_norm` | `max(0, max_steps - current_step) / max(max_steps, 1)` | `HospitalityState` **[VERIFIED]** |
| 2 | `micro_step_frac` | `micro_step_idx / 6.0` | `HospitalityRLEnv` / `Runner` **[FUTURE CHANGE]** |
| 3 | `idle_agents_frac` | `idle_count / max(n_agents, 1)` | `state.agents` **[VERIFIED]** |
| 4 | `waiting_agents_frac` | `waiting_count / max(n_agents, 1)` | `state.agents` **[VERIFIED]** |
| 5 | `deadlocked_agents_frac` | `len(deadlock_cycle_ids) / max(n_agents, 1)` | `state.deadlock_cycle_ids` **[VERIFIED]** |
| 6 | `wait_for_edges_norm` | `min(len(wait_for_edges) / max(n_agents, 1), 1.0)` | `state.wait_for_edges` **[VERIFIED]** |
| 7 | `proximity_congestion` | `close_active_pairs(manhattan <= 2) / max(active_pairs, 1)` | `state.agents` **[VERIFIED]** |
| 8 | `hotspot_intensity` | `min(len(state.hotspots) / 10.0, 1.0)` | `state.hotspots` **[VERIFIED]** |
| 9 | `passing_bay_count_norm` | `min(len(state.passing_bays) / 4.0, 1.0)` | `state.passing_bays` **[VERIFIED]** |
| 10 | `passing_bay_occupied_frac` | `occupied_bays / max(len(state.passing_bays), 1)` | `state.passing_bays`, `state.agents` **[VERIFIED]** |
| 11 | `released_completion_frac` | `completed_released / max(total_released, 1)` | `state.requests` **[VERIFIED]** |
| 12 | `pending_requests_norm` | `min(pending_released / 12.0, 1.0)` | `state.requests` **[VERIFIED]** |
| 13 | `in_flight_requests_norm` | `min(in_flight_released / 12.0, 1.0)` | `state.requests` **[VERIFIED]** |
| 14 | `max_pending_age_norm` | `min(max_pending_age / max(max_steps, 1), 1.0)` | `state.requests` **[VERIFIED]** |
| 15 | `min_effective_priority_norm` | `min(min_pending_eff_prio / 5.0, 1.0)` (`1.0` if none pending) | `state.requests` **[VERIFIED]** |
| 16 | `yield_occurred_last_step` | `1.0` if `state.yield_action is not None` else `0.0` | `state.yield_action` **[VERIFIED]** |
| 17 | `overflow_pending_flag` | `1.0` if `pending_released > 12` else `0.0` | Overflow guard **[FUTURE CHANGE]** |

**Actor Observation Total**: `156 + 300 + 48 + 288 + 18 = 810` floats.

### 5.3 Critic Observation Vector (`CRITIC_OBS_DIM = 822`, `float32`)

**[PROPOSED]** Follows the CTDE asymmetric Actor-Critic pattern established in `app/rl/ppo.py`: `critic_obs = concat([actor_obs (810), critic_extra (12)])`. During training, the Critic receives privileged training-only workload and episode-horizon indicators that are hidden from the Actor:

| Offset | Feature Name | Description / Normalization | Data Source |
|---:|---|---|---|
| 0 | `future_requests_norm` | `min(count(r.created_step > current_step) / 12.0, 1.0)` | `state.requests` **[VERIFIED]** |
| 1 | `next_arrival_delta_norm` | `min((next_created_step - current_step) / 10.0, 1.0)` (`1.0` if none) | `state.requests` **[VERIFIED]** |
| 2 | `total_known_completion_frac` | `requests_completed / max(len(state.requests), 1)` | `state.requests` **[VERIFIED]** |
| 3 | `total_remaining_work_norm` | Sum of remaining A* travel + dwell across active + future requests, normalized by `2 * (w + h) * 8` | Cached BFS/A* **[FUTURE CHANGE]** |
| 4 | `deadlock_incidents_norm` | `min(metrics.deadlock_incidents / 10.0, 1.0)` | `metrics.deadlock_incidents` **[VERIFIED]** |
| 5 | `recovery_success_ratio` | `successful_recoveries / max(recovery_attempts, 1)` | `HospitalityMetrics` **[VERIFIED]** |
| 6 | `resource_waits_norm` | `min(metrics.resource_waits / 30.0, 1.0)` | `metrics.resource_waits` **[VERIFIED]** |
| 7 | `collisions_prevented_norm` | `min(metrics.collisions_prevented / 30.0, 1.0)` | `metrics.collisions_prevented` **[VERIFIED]** |
| 8 | `avg_service_time_norm` | `min(metrics.avg_service_time / max(max_steps, 1), 1.0)` | `metrics.avg_service_time` **[VERIFIED]** |
| 9 | `facility_type_hotel` | `1.0` if `facility_type == HOTEL` else `0.0` | `HospitalityState.facility_type` **[VERIFIED]** |
| 10 | `walkable_density` | `len(agents) / max(w * h - len(obstacles), 1)` | `HospitalityState` **[VERIFIED]** |
| 11 | `grid_scale_norm` | `min((w * h) / 200.0, 1.0)` | `HospitalityState` **[VERIFIED]** |

### 5.4 Static Distance Caching & Missing Engine Data Summary

- **[FUTURE CHANGE]** `HospitalityObservationBuilder` precomputes a 2D BFS distance map (`_compute_bfs_distance_map` pattern from `app/rl/env.py`) for every station, target, and agent home cell upon `reset()` (static obstacles only). All A* distances in observation blocks A, B, D, and Critic extra are $O(1)$ array lookups, avoiding running A* inside observation construction.
- **Engine Data Gaps Identified**:
  1. `ServiceAgent.steps_waiting` is cumulative; **consecutive** waiting steps must be tracked in `HospitalityObservationBuilder` (just as `WarehouseRLEnv` tracks `_stall_counts`).
  2. `CustomerRequest.effective_priority` is currently only refreshed inside `allocate_requests()`; a `refresh_pending_priorities()` call is required before building observations.
  3. `ResourceStation.queue_agent_ids` is cleared at the start of `step()` and populated during `_enter_station_if_ready()`, so it reflects agents queued during the most recent simulation step.

---

## 6. Action Space and Coordination Design

### 6.1 Evaluation of Candidate Approaches

| Approach | Description | Evaluation | Verdict |
|---|---|---|---|
| **A. Low-Level Movement** (`UP/DOWN/LEFT/RIGHT/WAIT` per agent) | Replicates `WarehouseRLEnv` | Forces PPO to re-learn A* routing, multi-phase station docking, dwell timers, and passing-bay retreats where Warehouse PPO struggled (`0%` on `narrow_corridor`), while bypassing `HospitalityEngine`'s proven space-time `ReservationTable` and 2-pass recovery. | **Rejected** |
| **B. Independent Per-Agent Request Selection** | Each idle agent picks a request index independently | **Critical conflict flaw**: Multiple idle agents simultaneously selecting the same `REQ-id` creates colliding assignments, requiring arbitrary tie-breaking, inducing non-stationarity, and wasting actions. | **Rejected** |
| **C. Centralized Coordinated Assignment** | One policy assigns feasible `(agent, request)` pairs globally | Eliminates duplicate assignments at the source. Sub-variants: **Single-shot** (only 1 assignment per sim step—wastes steps when 4 agents are idle at $t=0$) vs **Intra-step Sequential Pair-Selection (C1)** (assigns 0..K feasible pairs sequentially before advancing `engine.step()`). | **C1 Selected** |
| **D. Hierarchical / Hybrid Coordination** | High-level RL dispatcher + low-level RL movement/yield policy | High non-stationarity across coupled levels; incompatible with single `Categorical` `ActorCritic` without major PPO rewrite; unnecessary since `HospitalityEngine`'s space-time A* + 2-pass recovery already guarantees 100% completion safety. | **Deferred** (future Stage 3 option) |

### 6.2 Concrete Recommended Design: Centralized Sequential Pair-Assignment (`Discrete(73)`)

**[PROPOSED]** At simulation step $t$, before calling `HospitalityEngine.step()`, the environment executes a bounded micro-decision loop (`micro_step = 0, 1, ..., MAX_AGENTS - 1`):

```python
ACTION_DIM = MAX_AGENTS * MAX_REQUESTS + 1  # 6 * 12 + 1 = 73
DEFER_ACTION_IDX = MAX_AGENTS * MAX_REQUESTS  # 72
```

- **Action `k in 0..71`**: Assign agent at slot `a = k // 12` to request at slot `r = k % 12`.
- **Action `72` (`DEFER / ADVANCE_STEP`)**: End assignment decisions for simulation step $t$ and advance `HospitalityEngine.step()` by 1 timestep.

#### Action Masking Rules (`bool[73]`)

An action `k` is valid (`mask[k] == True`) iff:
- For `k < 72` (`a = k // 12`, `r = k % 12`):
  1. `a < len(state.agents)` and `state.agents[a].phase == "idle"` and `state.agents[a].assigned_request_id is None`.
  2. Slot `r` holds an active released request (`req.created_step <= state.current_step`, `req.status == "pending"`, `req.assigned_agent_id is None`).
  3. The request's `station_id` and `target_id` exist in `state.stations` / `state.targets`.
- For `k == 72` (`DEFER`):
  - **Always `True`** (`mask[72] = True`).

#### Why This Directly Solves Every Coordination Requirement

1. **Zero Duplicate Assignments**: Immediately after micro-step $m$ executes `assign_request(agent_a, req_r)`, `agent_a.phase` becomes `"to_station"` and `req_r.status` becomes `"assigned"`. At micro-step $m+1$ (still at simulation step $t$), the mask automatically sets `False` for every action involving `a` or `r`. Two agents can **never** claim the same request.
2. **Simultaneous Multi-Agent Dispatch Without Lag**: At $t=0$ in `busy_dining_hall` (4 idle agents, 4 pending requests), the policy executes 4 micro-steps in $t=0$ and picks `DEFER` on micro-step 4—all 4 agents begin moving simultaneously on step 1, with zero wasted timesteps.
3. **Intentional Deferral**: Because `DEFER` (`72`) is always unmasked, the policy can assign 2 requests and defer the 3rd when a station (`capacity=1`) is saturated or when a closer specialist is 1–2 steps from becoming idle.
4. **No Unnecessary Reassignment**: Once a request is `assigned`, `picking_up`, or `delivering`, it is masked out from reassignment, preventing mid-route thrashing.
5. **100% Compatibility with `ActorCritic`**: Uses a standard 1D `spaces.Discrete(73)` space and boolean mask `torch.Tensor` of shape `(73,)`, plugging directly into `ActorCritic.get_action_and_value(obs, action_mask=mask, critic_obs=cobs)` with `Categorical(logits=logits.masked_fill(~mask, -1e9))`. No `MultiDiscrete` or custom autoregressive decoder is required.

#### Note on Alternative Multi-Head / MultiDiscrete Formulations

`MultiDiscrete([MAX_REQUESTS + 1] * MAX_AGENTS)` cannot natively mask *cross-agent* duplicate choices without sequential conditional masking (i.e., autoregressive decoding), which requires modifying `ActorCritic` and `RolloutBuffer`. Intra-step sequential pair selection achieves the exact same joint coordination expressiveness while keeping `ActorCritic` and `RolloutBuffer` 100% unmodified.

---

## 7. Reward Function Specification

**[PROPOSED]** The reward function balances immediate dispatch quality (on assignment micro-steps) with physical execution outcomes (on step-advancing `DEFER` micro-steps). All milestone bonuses use one-time episode tracking sets so no achievement is rewarded twice.

### 7.1 Reward Calculation Timing (Two-Phase Attribution)

1. **Assignment Micro-Step (`0 <= action < 72`)**: Receives **Dispatch Shaping** ($R_{\text{dispatch}}$) evaluating the quality of the `(agent, request)` match just made. Simulation time does not advance.
2. **Step-Advancing Micro-Step (`action == 72`, or auto-advance when no feasible pairs remain)**: Executes `engine.step()` and receives **Simulation Outcome Reward** ($R_{\text{sim}}$) reflecting progress, pickups, completions, waits, congestion, deadlocks, and starvation.

*(Note: When zero feasible pairs exist, e.g. all agents are busy or no requests are pending, `HospitalityRLEnv` auto-advances `engine.step()` internally or records a single forced `DEFER` step? See Section 8.2: auto-advancing non-decision simulation steps during training skips trivial no-choice `DEFER` transitions so the rollout buffer only stores meaningful decision points while accumulating intermediate $R_{\text{sim}}$ cleanly onto the most recent transition—or steps once per sim step with `DEFER` unmasked. Both options are analyzed in Section 8.2; we recommend **decision-epoch skipping when `feasible_pairs == 0`** so PPO does not waste capacity predicting `DEFER` when it is the only valid action!)*

### 7.2 Individual Reward Components & Proposed Initial Weights

#### A. Dispatch Shaping Components (per `(agent, request)` assignment)

| Component | Sign | Proposed Weight / Formula | Purpose & Reasoning |
|---|---|---|---|
| `r_specialist` | `+` / `-` | `+0.30` if `is_role_specialist` else `-0.10` | Encourages role matching without forbidding fast generalist fallback when specialists are distant/busy. |
| `r_urgency` | `+` | `+0.25 * (1 - min(eff_prio / 3.0, 1)) + 0.15 * min(age / 12.0, 1)` | Rewards serving VIP (`priority=1`) and aged requests promptly. |
| `r_efficiency` | `+` | `+0.25 * (1.0 - astar_total_trip_norm)` | Prefers shorter `(agent -> station -> target)` A* routes over cross-map detours. |
| `r_station_load` | `-` | `-0.25 * max(0, (active + inbound_after) - station.capacity)` | Penalizes over-committing multiple agents simultaneously to a full `capacity=1` station. |
| `r_invalid` | `-` | `-0.50` (defensive guard only; masked during normal operation) | Prevents invalid assignment attempts if mask is bypassed in unit tests. |

#### B. Simulation-Step Components (accumulated across each `engine.step()`)

| Component | Sign | Proposed Weight / Formula | Timing & Anti-Double-Counting |
|---|---|---|---|
| `r_step` | `-` | `-0.04` per simulation step | Incentivizes shorter makespan (matches Warehouse scale). |
| `r_progress` | `+` | `+0.10 * sum_active(pre_astar - post_astar) / max(n_agents, 1)` | Only for agents in `to_station` / `to_target` (not idle return home). |
| `r_pickup` | `+` | `+1.50` per request entering `delivering` | Guarded by `_picked_up_bonus_given: set[str]` (once per request). |
| `r_complete` | `+` | `+5.00 + 1.50 * max(0, 4 - min(req.priority, 3))` (`+8.0` P1, `+6.5` P2, `+5.0` P3) | Guarded by `_completed_bonus_given: set[str]` (once per request). |
| `r_team_done` | `+` | `+10.0 + 0.05 * max(0, max_steps - current_step)` | Guarded by `_team_bonus_given: bool` (once per episode). |
| `r_wait` | `-` | `-0.08 * waiting_agents / max(n_agents, 1)` | Penalizes active agents stalled in `waiting` status. |
| `r_queue` | `-` | `-0.12 * sum(len(s.queue_agent_ids)) / max(n_agents, 1)` | Penalizes station queuing caused by poorly timed dispatch. |
| `r_congestion` | `-` | `-0.10 * proximity_congestion` | Penalizes crowding active agents within Manhattan $\le 2$. |
| `r_deadlock_incident` | `-` | `-1.00 * delta(metrics.deadlock_incidents)` | Penalizes triggering new wait-for cycles. |
| `r_deadlock_step` | `-` | `-0.35 * (len(deadlock_cycle_ids) / max(n_agents, 1))` | Penalizes persistent unresolved deadlocks each step. |
| `r_recovery` | `+` | `+0.40 * delta(metrics.successful_recoveries)` | Smaller than `-1.00` incident penalty (`net = -0.60`), preventing reward hacking by creating deadlocks just to recover them. |
| `r_starvation` | `-` | `-0.05 * sum(max(0, age - 12) / 12.0)` over pending reqs (capped at `-0.50`/step) | Penalizes leaving released requests unserved past `2 * AGING_INTERVAL_STEPS`. |
| `r_excess_move` | `-` | `-0.02 * idle_shuffling_agents / max(n_agents, 1)` | Light penalty for idle non-assigned movement noise. |
| `r_fairness` | `+` | Terminal only: `+1.50 * (1.0 - min(std(completed_per_agent) / max(mean, 1), 1.0))` when `n_agents > 1` and episode completes | Encourages balanced fleet utilization without per-step double counting. |

### 7.3 Team vs. Individual Credit & Normalization

- Because Hospitality RL uses a **single centralized dispatcher**, every transition is a **team-level decision** ($R_t = R_{\text{dispatch}} + R_{\text{sim}}$). There is no multi-agent credit assignment conflict between separate actors.
- **Scale & Normalization**: Expected episode return on a 6-request map is roughly **+45 to +75**, with single-step magnitudes in `[-1.5, +12.0]`. PPO already normalizes advantages per rollout batch (`(adv - mean) / (std + 1e-8)` in `app/rl/ppo.py:460`). Optionally apply a fixed scalar multiplier `reward_scale = 0.1` inside `HospitalityRewardCalculator` (config flag) if value loss exceeds `50.0` during initial Stage 2D sweeps.

---

## 8. Environment Interaction

### 8.1 Step & Micro-Step Sequence

```mermaid
sequenceDiagram
    participant Trainer as HospitalityPPOTrainer
    participant Env as HospitalityRLEnv
    participant Engine as HospitalityEngine
    participant Obs as ObsBuilder & Mask
    participant Rew as RewardCalculator

    Trainer->>Env: reset(seed, options)
    Env->>Engine: HospitalityEngine(initial_state with strategy="rl")
    Env->>Engine: refresh_pending_priorities()
    Env->>Obs: build_observation(), build_critic_observation(), build_action_mask()
    Env-->>Trainer: obs(810), info(action_mask, critic_obs)

    loop Until terminated or truncated
        Trainer->>Env: step(action in 0..72)
        alt action < 72 (Assign agent_a -> req_r)
            Env->>Engine: assign_request(agent_a.id, req_r.id)
            Env->>Rew: compute_dispatch_reward(pre_state, agent_a, req_r)
            Note over Env: micro_step += 1
            alt micro_step >= MAX_AGENTS or feasible_pairs == 0
                Env->>Rew: capture_pre_step(engine.state)
                Env->>Engine: step() [dwell, A*, reservations, safety, recovery]
                Env->>Rew: compute_step_reward(pre, post, metrics_delta)
            end
        else action == 72 (DEFER)
            Env->>Rew: capture_pre_step(engine.state)
            Env->>Engine: step()
            Env->>Rew: compute_step_reward(pre, post, metrics_delta)
        end
        loop Decision-Epoch Fast-Forward (while not done and feasible_pairs == 0)
            Env->>Rew: capture_pre_step(engine.state)
            Env->>Engine: step()
            Env->>Rew: accumulate step reward
        end
        Env->>Engine: refresh_pending_priorities()
        Env->>Obs: build next obs(810), critic_obs(822), action_mask(73)
        Env-->>Trainer: next_obs, reward, terminated, truncated, info
    end
```

### 8.2 Decision-Epoch Fast-Forwarding Rationale

**[PROPOSED]** When all agents are busy (`idle == 0`) or no pending requests are currently released (`pending == 0`), the only valid action in `Discrete(73)` is `DEFER (72)`. Letting PPO execute forced single-option steps wastes ~70–85% of rollout transitions on deterministic `log_prob = 0.0` samples (`entropy = 0.0`) that dilute policy gradients.

By fast-forwarding `engine.step()` inside `HospitalityRLEnv.step()` whenever `feasible_pairs == 0` (accumulating discounted or summed intermediate `R_sim` into the decision transition's reward, and halting immediately upon episode termination or as soon as `feasible_pairs > 0`), **100% of stored PPO transitions represent real coordination choices**.

### 8.3 Authoritative Engine Boundaries & Required Future Hooks

**Engine Responsibilities (Unchanged)**:
- Space-time A* path planning (`find_space_time_path`) and `ReservationTable`.
- Movement legality, obstacle avoidance, vertex/edge-swap conflict arbitration.
- Station capacity enforcement, parallel adjacent docking, and `dwell_remaining`.
- Polite idle-agent yielding and 2-pass deadlock cycle recovery (`_recover_from_deadlock`).
- Request lifecycle validity and `HospitalityMetrics` accounting.

**Required Future Hooks (`[FUTURE CHANGE]` for Stage 2B/2C — DO NOT implement now)**:
1. `backend/app/hospitality/models.py`:
   - Add `RL = "rl"` to `HospitalityStrategy`.
   - Add optional `rl_model_id: Optional[str] = None` to `HospitalityState` (for UI/replay visibility).
2. `backend/app/hospitality/engine.py`:
   - Add `refresh_pending_priorities(self) -> None`: updates `effective_priority` for pending released requests.
   - Add `assign_request(self, agent_id: str, request_id: str) -> bool`: validates and performs single `(agent, request)` assignment using the exact same transitions and logging as `allocate_requests()`.
   - Update `HospitalityEngine.step()`:
     - Skip `self.allocate_requests()` when `self.state.strategy == "rl"` (still call `self.refresh_pending_priorities()`).
     - Include `"rl"` alongside `"full"` in `use_reservation`, `use_deadlock_recovery`, and `use_priority`.
3. `backend/app/hospitality/session.py` & `router.py`:
   - Support optional `rl_model_id` on `HospitalitySession.load()` / `set_strategy()` / `LoadHospitalityScenarioRequest` / `SetStrategyRequest`.
   - Lazy-load `HospitalityPolicyRunner` only when `strategy == HospitalityStrategy.RL`.

---

## 9. Training and Evaluation

### 9.1 PPO Architecture & Starting Hyperparameters

**[PROPOSED]** Reuses `ActorCritic` from `app/rl/ppo.py` with wider hidden layers (`256` vs Warehouse's `128`) to match `OBS_DIM = 810`, `CRITIC_OBS_DIM = 822`, `ACTION_DIM = 73`.

| Hyperparameter | Warehouse PPO (Verified) | Hospitality PPO Starting Point | Reasoning |
|---|---:|---:|---|
| `obs_dim` / `critic_obs_dim` | `251` / `259` | `810` / `822` | Padded entity + pairwise + CTDE workload state. |
| `action_dim` | `5` | `73` | `6 * 12 + 1` masked discrete pair/defer actions. |
| `hidden_dim` | `128` | `256` | Larger state & 73-logit head need greater representational capacity. |
| `total_episodes` | `200` (service default `150`) | `600` | Multi-scenario generalization + randomized arrivals. |
| `max_steps_per_episode` | `80` | `120` | Matches `HospitalitySession` default `max_steps=120`. |
| `rollout_min_transitions` | `512` | `512` | Decision-epoch skipping yields ~10–25 decisions/ep → ~20–40 episodes per update; consider `256` for fast smoke tests. |
| `learning_rate` | `5e-4` (`linear` decay) | `3e-4` (`linear` decay to `15%`) | Slightly gentler LR for 73-action masked Categorical updates. |
| `gamma` / `gae_lambda` | `0.99` / `0.95` | `0.99` / `0.95` | Proven horizon discounting for ~120-step episodes. |
| `clip_eps` | `0.2` | `0.2` | Standard PPO clipping. |
| `ppo_epochs` | `4` | `4` | Standard sample reuse. |
| `minibatch_size` | `128` | `128` | Matches rollout buffer size. |
| `entropy_coef` | `0.025` | `0.02` | Encourages exploration over feasible `(agent, request)` pairs and `DEFER`. |
| `value_coef` | `0.5` | `0.5` | Paired with optional `reward_scale` if value loss spikes. |
| `max_grad_norm` | `0.5` | `0.5` | Matches Warehouse PPO. |

### 9.2 Episode Termination Conditions

- **Terminated (`terminated = True`)**: `all(r.status == "completed" for r in state.requests)` with non-empty `state.requests` (`state.status == "completed"`).
- **Truncated (`truncated = True`)**: `state.current_step >= max_steps` without completing all requests (`state.status == "max_steps_reached"`).
- *(Note: Because `strategy="rl"` enables `use_deadlock_recovery=True` and `use_reservation=True`, `state.status == "deadlocked"` should not trigger unless an unrecoverable geometric seal occurs; if it does, treat as `terminated = True` with failure penalty).*

### 9.3 Scenario Randomization & Train / Validation / Test Splits

Because there are **5 predefined scenarios**, we specify **two complementary evaluation protocols**:

1. **Protocol A — Demand & Timing Generalization (Production Mixed Model)**:
   - **Training (`scenario_name="mixed_randomized"`, seeds `1000..4999`)**: Samples across all 5 base topologies (`bistro_narrow_aisle`, `busy_dining_hall`, `kitchen_rush_hour`, `hotel_corridor_crossing`, `grand_hotel_atrium`), applying controlled domain randomization:
     - Perturbs initial request `priority` (`1..3`) and `created_step` (`0..8`).
     - Randomizes agent starting priorities (`1..3`) and up to `2–4` dynamic `inject_request()` arrivals mid-episode (`steps 5..30`) with guaranteed reachability.
   - **Validation (best-checkpoint selection)**: Fixed deterministic validation seeds `[5001, 5002]` across all 5 scenarios (with randomized demand).
   - **Testing (Final Benchmark)**:
     - Canonical unmodified 5 scenarios (`seed=0`, matching `test_hospitality_strategies.py`).
     - Unseen dynamic-demand seeds `[101, 202, 303, 404, 505]` across all 5 maps, benchmarked head-to-head against `full`, `priority`, `reservation`, and `deadlock`.

2. **Protocol B — Zero-Shot Topology Holdout (Generalization Research Split)**:
   - **Train (3 maps)**: `bistro_narrow_aisle`, `busy_dining_hall`, `hotel_corridor_crossing`.
   - **Validation (1 map)**: `kitchen_rush_hour` (high congestion, 8 requests).
   - **Held-out Test (1 map)**: `grand_hotel_atrium` (14×11 multi-zone hotel floor, 2 passing bays, capacity-2 elevator).

### 9.4 Deterministic Evaluation, Checkpoint Metadata & Versioning

- **Deterministic Evaluation**: `HospitalityPolicyRunner(model, deterministic=True)` picks `argmax(masked_logits)` (no stochastic fallback needed since `HospitalityEngine` resolves movement deadlocks!).
- **Checkpoint Directory**: `experiments/hospitality_rl_checkpoints/` (`<model_id>.pt` + `<model_id>.json`).
- **Required Checkpoint Metadata Schema**:
  - `domain`: `"hospitality"`
  - `schema_version`: `"1.0"`
  - `model_id`, `model_name`, `scenario_name`, `split_mode` (`"mixed_randomized"` or `"holdout"`)
  - `obs_dim`: `810`, `critic_obs_dim`: `822`, `action_dim`: `73`, `hidden_dim`: `256`
  - `max_agents`: `6`, `max_requests`: `12`, `max_stations`: `4`
  - `episode`, `best_episode`, `total_episodes`, `total_timesteps`, `device`, `updated_at`
  - `config`, `latest_metrics`, `eval_summary`
- **Model Compatibility Enforcement**: `load_hospitality_checkpoint()` validates `payload.get("domain") == "hospitality"`, `schema_version == "1.0"`, and exact `(obs_dim, critic_obs_dim, action_dim)` match, raising `ValueError` (mapped to HTTP `422`) on mismatch or if someone attempts to load a Warehouse checkpoint.

---

## 10. File Structure

**[PROPOSED]** Exact module layout for Stages 2B–2E:

```text
backend/app/
├── rl/                              # [UNCHANGED] Warehouse RL + shared ActorCritic/RolloutBuffer
│   ├── __init__.py
│   ├── ppo.py                       # Reused: ActorCritic, RolloutBuffer, resolve_device
│   ├── env.py
│   ├── service.py
│   ├── router.py
│   ├── benchmark.py
│   └── results.py
└── hospitality/
    ├── __init__.py
    ├── models.py                    # [FUTURE CHANGE] Add HospitalityStrategy.RL, rl_model_id
    ├── engine.py                    # [FUTURE CHANGE] Add refresh_pending_priorities, assign_request, strategy='rl'
    ├── planner.py                   # [UNCHANGED]
    ├── scenario_loader.py           # [UNCHANGED]
    ├── session.py                   # [FUTURE CHANGE] Lazy RL runner support when strategy='rl'
    ├── router.py                    # [FUTURE CHANGE] Accept strategy='rl' + rl_model_id; include rl router
    └── rl/                          # [FUTURE CHANGE] New Hospitality RL package
        ├── __init__.py
        ├── observations.py          # HospitalityObservationBuilder, static BFS cache, 810/822 dims
        ├── actions.py               # Discrete(73) pair/defer mapping & boolean action masking
        ├── rewards.py               # HospitalityRewardCalculator (dispatch + step outcome rewards)
        ├── env.py                   # HospitalityRLEnv(gym.Env) + scenario demand randomizer
        ├── policy.py                # HospitalityPolicyRunner + domain-validated checkpoint I/O
        ├── trainer.py               # HospitalityPPOConfig, HospitalityPPOTrainer, evaluate_hospitality_policy
        ├── benchmark.py             # Compare full/priority/reservation/deadlock/rl across 5 maps + seeds
        ├── service.py               # HospitalityRLService (background training & model registry)
        ├── schemas.py               # Pydantic request/response schemas for /api/hospitality/rl/*
        └── router.py                # FastAPI endpoints under /api/hospitality/rl/*

experiments/
├── rl_checkpoints/                  # [UNCHANGED] Warehouse checkpoints
├── rl_results.json                  # [UNCHANGED] Warehouse results
├── hospitality_rl_checkpoints/      # [FUTURE CHANGE] Hospitality checkpoints (.pt + .json)
└── hospitality_rl_results.json      # [FUTURE CHANGE] Hospitality eval/benchmark results
```

*Justification note*: Every module above maps cleanly to a single responsibility (`observations`, `actions`, `rewards`, `env`, `policy`, `trainer`, `benchmark`, `service`, `schemas`, `router`), matching the prompt's candidate module list while adding `benchmark.py` and `router.py` to keep Hospitality API & comparison isolated from Warehouse RL.

---

## 11. Implementation Roadmap

### Stage 2B: Environment and Observation Implementation
- **Deliverables**:
  - `backend/app/hospitality/rl/observations.py` (`OBS_DIM=810`, `CRITIC_OBS_DIM=822`, static BFS distance cache, slot tracker, consecutive wait tracker).
  - `backend/app/hospitality/rl/env.py` skeleton (`reset()`, observation spaces, scenario loader & demand randomizer).
  - `HospitalityEngine.refresh_pending_priorities()` in `engine.py`.
  - Unit tests verifying observation shapes, `[0, 1]` bounds, padding, no future-request leakage in Actor obs, and `check_env` compatibility (with stub/basic action step).
- **Acceptance Criteria**:
  - `obs.shape == (810,)`, `critic_obs.shape == (822,)`, `dtype == float32`, zero `NaN`/`Inf`.
  - Requests with `created_step > current_step` never appear in Actor `obs`.
  - All 5 scenarios load and reset deterministically with seeded randomization.

### Stage 2C: Coordinated Action Integration
- **Deliverables**:
  - `backend/app/hospitality/rl/actions.py` (`ACTION_DIM=73`, pair encode/decode, action masking).
  - `HospitalityEngine.assign_request(agent_id, request_id)` and `HospitalityStrategy.RL` handling in `engine.py` and `models.py`.
  - Complete micro-step loop and decision-epoch fast-forwarding in `HospitalityRLEnv.step()`.
  - Unit tests proving zero duplicate assignments, specialist/generalist legality, `DEFER` behavior, and `gymnasium.utils.env_checker.check_env(env)` passing.
- **Acceptance Criteria**:
  - `check_env(HospitalityRLEnv(...))` passes cleanly.
  - Masked random policy completes episodes without duplicate assignments, collisions, or invalid-state crashes across all 5 scenarios.
  - All existing `test_hospitality_*.py` tests remain 100% green.

### Stage 2D: Reward Instrumentation and PPO Training
- **Deliverables**:
  - `backend/app/hospitality/rl/rewards.py` (`HospitalityRewardCalculator`).
  - `backend/app/hospitality/rl/policy.py` and `trainer.py` (`HospitalityPPOConfig`, `HospitalityPPOTrainer`, reusing `ActorCritic` and `RolloutBuffer` from `app.rl.ppo`).
  - Training smoke test and baseline hyperparameter sweep across Protocol A (`mixed_randomized`) and Protocol B (holdout).
- **Acceptance Criteria**:
  - Every reward milestone (`pickup`, `complete`, `team_done`) fires at most once per entity/episode.
  - Short training smoke test (e.g., 15–30 episodes) runs end-to-end, saves `.pt` + `.json` under `experiments/hospitality_rl_checkpoints/`, and shows finite losses and increasing/valid returns.
  - Trained policy achieves $\ge 95\%$–$100\%$ completion on all 5 canonical scenarios and improves or matches `FULL` on `avg_service_time`, `resource_waits`, or `deadlocks_detected` under dynamic demand seeds.

### Stage 2E: Evaluation, Checkpoints and Backend Integration
- **Deliverables**:
  - `backend/app/hospitality/rl/service.py`, `schemas.py`, `benchmark.py`, `router.py`.
  - `HospitalitySession` & `backend/app/hospitality/router.py` integration for `strategy="rl"` and `rl_model_id`.
  - Compatibility validation rejecting Warehouse checkpoints or mismatched schemas with HTTP `422`.
- **Acceptance Criteria**:
  - Live simulation endpoints (`/api/hospitality/scenario/load/{map_id}`, `/simulate/step`, `/simulate/run`) work seamlessly with `strategy: "rl"`.
  - `/api/hospitality/rl/*` endpoints support training, status polling, model load/list/delete, evaluation, and 5-strategy benchmarking (`full`, `priority`, `reservation`, `deadlock`, `rl`).
  - Existing Warehouse `/api/rl/*` and `/api/hospitality/*` routes continue passing without `gymnasium` import failures when RL isn't invoked.

### Stage 2F: Regression Testing and Final Verification
- **Deliverables**:
  - Comprehensive test suite `backend/tests/test_hospitality_rl.py` covering obs, masking, rewards, training, checkpoint versioning, session playback, API endpoints, and benchmark comparison.
  - Full backend regression run (`pytest`) across Warehouse, Warehouse RL, Hospitality, and Drone tests.
- **Acceptance Criteria**:
  - All new Hospitality RL tests pass deterministically.
  - Zero regressions in `test_hospitality_*.py`, `test_rl_integration.py`, and all existing tests.

---

## 12. Risks and Mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **PPO learns to spam `DEFER` to avoid wait/deadlock penalties** | Medium | High | Keep step penalty (`-0.04`) + request starvation penalty (`-0.05/step` past age 12) + large completion bonuses (`+5..+8` + `+10` team bonus); verify during Stage 2D that `DEFER` rate stays balanced. |
| **Reward hacking via deadlock creation + recovery bonus** | Medium | Medium | Make `r_deadlock_incident (-1.00)` strictly larger in magnitude than `r_recovery (+0.40)` so net deadlock creation is always `-0.60` or worse. |
| **Action-slot permutation sensitivity** | Low–Med | Medium | Use persistent request slot indices per episode (stable IDs once released) and include the aligned `6×12×4` pairwise compatibility block directly in `OBS_DIM`. |
| **Overfitting to 5 static scenarios** | High | High | Train with Protocol A demand/priority/arrival randomization (`inject_request()`) AND verify spatial generalization with Protocol B (holdout `grand_hotel_atrium`). |
| **Checkpoint cross-contamination with Warehouse RL** | Low | High | Store in `experiments/hospitality_rl_checkpoints/` and enforce `domain == "hospitality"` + `schema_version` + `(810, 822, 73)` dimension checks on load. |
| **Breaking non-RL Hospitality tests when `gymnasium`/`torch` absent** | Medium | High | Keep `app/hospitality/rl/*` lazily imported inside `strategy == "rl"` paths, preserving `test_hospitality_api.py`'s import isolation. |

---

## 13. Final Architecture Decisions

### Summary Decision Matrix

| Decision Area | Final Stage 2A Decision | Status |
|---|---|---|
| **RL Role in Hospitality** | Coordinated request-to-agent dispatch & timing (`Discrete(73)`), NOT low-level grid movement | **[PROPOSED]** |
| **Coordination Mechanism** | Centralized intra-step sequential pair selection (`agent_slot`, `request_slot`) + `DEFER` with strict boolean masking | **[PROPOSED]** |
| **Decision-Epoch Stepping** | Fast-forward `engine.step()` automatically whenever `feasible_pairs == 0` | **[PROPOSED]** |
| **Observation Dimensions** | Actor `810` floats; Critic `822` floats (adds 12 privileged training-only workload/episode features) | **[PROPOSED]** |
| **Padded Entity Limits** | `MAX_AGENTS = 6`, `MAX_REQUESTS = 12`, `MAX_STATIONS = 4` | **[PROPOSED]** |
| **PPO Backbone** | Reuse `ActorCritic` & `RolloutBuffer` from `app/rl/ppo.py` unmodified (`hidden_dim = 256`) | **[PROPOSED]** |
| **Movement & Safety Authority** | `HospitalityEngine` executes Space-Time A*, `ReservationTable`, polite yield, and 2-pass deadlock recovery for `strategy="rl"` | **[PROPOSED]** |
| **Checkpoint Isolation** | Separate `experiments/hospitality_rl_checkpoints/` with `domain="hospitality"` & `schema_version="1.0"` | **[PROPOSED]** |

### Explicit Boundary Summary

- **Verified Existing Functionality**: `HospitalityEngine` (4 strategies, `ROLE_AFFINITY`, aging, space-time A*, 2-pass recovery), 5 YAML scenarios, `HospitalitySession`, `/api/hospitality/*`, `ActorCritic`/`RolloutBuffer` in `app/rl/ppo.py`, and `WarehouseRLEnv` (`OBS_DIM=251`, `CRITIC_OBS_DIM=259`, `warehouse_ppo` checkpoint).
- **Proposed Design Decisions**: Everything in Sections 4–12 (`Discrete(73)` sequential pair-assignment, `810/822` CTDE observations, two-phase reward shaping, decision-epoch fast-forwarding, Protocol A & B splits, `app/hospitality/rl/` layout).
- **Required Future Code Changes**: `HospitalityStrategy.RL`, `HospitalityEngine.refresh_pending_priorities()`, `HospitalityEngine.assign_request()`, `strategy="rl"` branch in `engine.py`/`session.py`/`router.py`, and the new `backend/app/hospitality/rl/` package.
- **Unresolved Questions Requiring Approval Before Stage 2B**:
  1. **Training Protocol Priority**: Should the primary default Hospitality RL checkpoint train on **Protocol A** (all 5 maps with randomized arrivals/priorities) for maximum benchmark performance, or **Protocol B** (3 train / 1 val / 1 holdout `grand_hotel_atrium`) as the primary deliverable? (Both can be supported via `scenario_name` presets.)
  2. **Dynamic Request Injection Budget During Training**: Confirm whether mid-episode `inject_request()` randomization (`2–4` extra requests per episode) should be enabled by default in `mixed_randomized` training, since canonical evaluation scenarios have fixed `initial_requests`.
  3. **Frontend Integration Scope**: Confirm whether Stage 2E covers backend + API only, or also includes adding `"rl"` to the Hospitality UI dropdown (`frontend/js/hospitality.js` / `frontend/pages/hospitality.html`) in a later frontend stage.
  4. **Missing Audit Report**: Confirm whether `HOSPITALITY_RL_ARCHITECTURE_AUDIT.md` lives outside the repo or if this specification supersedes it as the canonical architecture reference.
